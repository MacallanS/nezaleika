from datetime import date, timedelta

from django.conf import settings
from django.db import transaction
from django.http import Http404, HttpResponse
from django.utils import timezone
from rest_framework import generics, status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from plants.models import PlantSpecies, UserPlant, WateringEvent
from plants.queries import household_plants_queryset, household_waterings_queryset
from plants.serializers import (
    FeedPlantSerializer,
    PlantSpeciesSerializer,
    UserPlantSerializer,
    WateringEventSerializer,
    plant_photo_url,
)
from plants.services.photos import InvalidPhoto, decode_data_url, photo_digest, photo_to_data_url
from accounts.query_token_auth import QueryTokenAuthentication
from plants.scriptable_render import render_scriptable_widget
from plants.services.schedule import (
    display_name,
    feed_sort_key,
    last_watering,
    local_date,
    next_due_at,
    plant_interval_days,
    plant_stats,
    planned_dates,
    watering_status,
)

MAX_CALENDAR_DAYS = 62


def plant_info(plant, request) -> dict:
    last = last_watering(plant)
    return {
        'id': plant.id,
        'name': plant.name,
        'species_name': plant.species.name_ru,
        'category': plant.species.category,
        'room': plant.room,
        'photo_url': plant_photo_url(plant, request),
        'interval_days': plant_interval_days(plant),
        'is_wick': bool(plant.is_wick),
        'last_watered_at': last.watered_at.isoformat() if last else None,
        'last_watered_by': display_name(last.watered_by) if last else '',
    }


def done_item(w) -> dict:
    return {
        'plant_id': w.user_plant_id,
        'watering_id': w.id,
        'watered_at': w.watered_at.isoformat(),
        'watered_by_name': display_name(w.watered_by),
    }


def parse_iso_date(raw: str | None, fallback: date) -> date:
    if not raw:
        return fallback
    try:
        return date.fromisoformat(raw)
    except ValueError:
        return fallback


class PlantSpeciesListView(generics.ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = PlantSpeciesSerializer
    pagination_class = None

    def get_queryset(self):
        return PlantSpecies.objects.all()

    def list(self, request, *args, **kwargs):
        from plants.services.species_search import filter_species

        q = request.query_params.get('q', '').strip()
        # Full catalog is not exposed — UI must search (min 2 chars).
        # Flexible match in Python: SQLite LOWER/icontains is unreliable for Cyrillic.
        if len(q) < 2:
            return Response([])
        qs = self.get_queryset()
        cat = request.query_params.get('category')
        if cat:
            qs = qs.filter(category=cat)
        matched = filter_species(list(qs), q, limit=30)
        return Response(self.get_serializer(matched, many=True).data)


class UserPlantViewSet(viewsets.ModelViewSet):
    permission_classes = [IsAuthenticated]
    serializer_class = UserPlantSerializer
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_queryset(self):
        return household_plants_queryset()

    @action(detail=True, methods=['post'], url_path='photo')
    def upload_photo(self, request, pk=None):
        plant = self.get_object()
        photo = request.FILES.get('photo')
        if not photo:
            return Response({'detail': 'Файл photo обязателен.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            plant.photo_data = photo_to_data_url(photo)
        except InvalidPhoto as e:
            return Response({'detail': str(e)}, status=status.HTTP_400_BAD_REQUEST)
        plant.save(update_fields=['photo_data', 'updated_at'])
        return Response(self.get_serializer(plant).data)

    @action(detail=True, methods=['get', 'post'], url_path='waterings')
    def waterings(self, request, pk=None):
        if request.method == 'GET':
            plant = self.get_object()
            events = plant.waterings.select_related('watered_by').order_by('-watered_at')[:200]
            return Response(WateringEventSerializer(events, many=True).data)

        ser = WateringEventSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        watered_at = ser.validated_data.get('watered_at') or timezone.now()
        day = local_date(watered_at)
        today = timezone.localdate()

        with transaction.atomic():
            try:
                plant = self.get_queryset().select_for_update().get(pk=pk)
            except UserPlant.DoesNotExist as exc:
                raise Http404 from exc
            existing = list(plant.waterings.all())
            already = any(local_date(w.watered_at) == day for w in existing)
            if already:
                return Response(
                    {'detail': 'Это растение уже полито в этот день.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            # First watering (after add) and past-date backfill are always allowed.
            # Live watering on today: only when overdue / due_today.
            if existing and day >= today:
                st = watering_status(plant)
                if st in ('ok', 'due_soon'):
                    return Response(
                        {'detail': 'Ещё рано поливать — дождитесь дня по графику.'},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
            event = ser.save(user_plant=plant, watered_by=request.user)
        return Response(WateringEventSerializer(event).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get'], url_path='stats')
    def stats(self, request, pk=None):
        return Response(plant_stats(self.get_object()))


class PlantPhotoView(APIView):
    """Public, content-addressed photo URL so <img> works without auth headers and caches forever."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, pk: int, digest: str):
        plant = UserPlant.objects.filter(pk=pk).only('photo_data').first()
        if not plant or not plant.photo_data or photo_digest(plant.photo_data) != digest:
            raise Http404
        content_type, body = decode_data_url(plant.photo_data)
        response = HttpResponse(body, content_type=content_type)
        response['Cache-Control'] = 'public, max-age=31536000, immutable'
        return response


class WateringDestroyView(generics.DestroyAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = WateringEventSerializer

    def get_queryset(self):
        return household_waterings_queryset()


class CalendarView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        today = timezone.localdate()
        start = parse_iso_date(request.query_params.get('from'), today.replace(day=1))
        end = parse_iso_date(request.query_params.get('to'), start + timedelta(days=41))
        if end < start:
            start, end = end, start
        if (end - start).days > MAX_CALENDAR_DAYS:
            end = start + timedelta(days=MAX_CALENDAR_DAYS)

        plants = list(household_plants_queryset())
        days: dict[str, dict] = {}

        def bucket(d: date) -> dict:
            return days.setdefault(d.isoformat(), {'done': [], 'planned': [], 'overdue': []})

        for p in plants:
            for w in p.waterings.all():
                d = local_date(w.watered_at)
                if start <= d <= end:
                    bucket(d)['done'].append(done_item(w))
            due = next_due_at(p)
            if due < today:
                if start <= due <= end:
                    bucket(due)['overdue'].append(p.id)
                if start <= today <= end:
                    bucket(today)['overdue'].append(p.id)
            for d in planned_dates(p, start, end, today):
                if d >= today:
                    bucket(d)['planned'].append(p.id)

        for b in days.values():
            b['done'].sort(key=lambda x: x['watered_at'])

        return Response(
            {
                'from': start.isoformat(),
                'to': end.isoformat(),
                'today': today.isoformat(),
                'plants': {str(p.id): plant_info(p, request) for p in plants},
                'days': days,
            }
        )


class AgendaView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        today = timezone.localdate()
        plants = list(household_plants_queryset())
        plants.sort(key=lambda p: feed_sort_key(p))
        sections: dict[str, list] = {'overdue': [], 'today': [], 'tomorrow': [], 'week': [], 'later': []}
        done_today = []

        for p in plants:
            due = next_due_at(p)
            delta = (due - today).days
            item = {'plant_id': p.id, 'due': due.isoformat(), 'days_until': delta}
            if delta < 0:
                sections['overdue'].append(item)
            elif delta == 0:
                sections['today'].append(item)
            elif delta == 1:
                sections['tomorrow'].append(item)
            elif delta <= 7:
                sections['week'].append(item)
            else:
                sections['later'].append(item)
            for w in p.waterings.all():
                if local_date(w.watered_at) == today:
                    done_today.append(done_item(w))

        done_today.sort(key=lambda x: x['watered_at'], reverse=True)
        return Response(
            {
                'today': today.isoformat(),
                'plants': {str(p.id): plant_info(p, request) for p in plants},
                'sections': sections,
                'done_today': done_today,
            }
        )


class FeedWateringView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        plants = list(household_plants_queryset())
        plants.sort(key=lambda p: feed_sort_key(p))
        data = FeedPlantSerializer(plants, many=True, context={'request': request}).data
        return Response(data)


class WidgetNextView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        plants = list(household_plants_queryset())
        plants.sort(key=lambda p: feed_sort_key(p))
        top = plants[:3]
        return Response(FeedPlantSerializer(top, many=True, context={'request': request}).data)


def widget_text_body(plants: list) -> str:
    """Plain text for iOS Shortcuts home-screen widgets."""
    if not plants:
        return 'Нет растений'
    plants = sorted(plants, key=lambda p: feed_sort_key(p))
    due = [p for p in plants if watering_status(p) in ('overdue', 'due_today')][:3]
    if not due:
        return 'Сегодня всё полито'
    names = ', '.join(p.name for p in due)
    return f'Полить сегодня: {names}'


class WidgetTextView(APIView):
    # Query ?token= for Shortcuts (no headers); Authorization: Token … still works.
    authentication_classes = [QueryTokenAuthentication]
    permission_classes = [IsAuthenticated]

    def get(self, request):
        plants = list(household_plants_queryset())
        return HttpResponse(widget_text_body(plants), content_type='text/plain; charset=utf-8')


def widget_due_plants(limit: int = 4) -> list:
    plants = list(household_plants_queryset())
    plants.sort(key=lambda p: feed_sort_key(p))
    due = [p for p in plants if watering_status(p) in ('overdue', 'due_today')]
    return due[:limit]


def widget_card_photo_url(plant, request) -> str | None:
    url = plant_photo_url(plant, request)
    if url:
        return url
    species = getattr(plant, 'species', None)
    raw = (getattr(species, 'image_url', None) or '').strip()
    if not raw:
        return None
    if raw.startswith('http://') or raw.startswith('https://'):
        return raw
    if request:
        return request.build_absolute_uri(raw if raw.startswith('/') else f'/{raw}')
    return raw if raw.startswith('/') else f'/{raw}'


def _no_store_response(data, status_code=status.HTTP_200_OK):
    response = Response(data, status=status_code)
    response['Cache-Control'] = 'no-store, no-cache, must-revalidate, max-age=0'
    response['Pragma'] = 'no-cache'
    return response


class WidgetCardsView(APIView):
    """JSON cards for Scriptable: photo + name + id for due plants."""

    authentication_classes = [QueryTokenAuthentication]
    permission_classes = [IsAuthenticated]

    def get(self, request):
        cards = []
        for p in widget_due_plants(4):
            cards.append(
                {
                    'id': p.id,
                    'name': p.name,
                    'status': watering_status(p),
                    'is_wick': bool(p.is_wick),
                    'photo_url': widget_card_photo_url(p, request),
                }
            )
        return _no_store_response({'plants': cards, 'empty_text': 'Сегодня всё полито'})


class WidgetWaterView(APIView):
    """Mark plant watered from Scriptable button (GET or POST + ?token=&plant_id=)."""

    authentication_classes = [QueryTokenAuthentication]
    permission_classes = [IsAuthenticated]

    def post(self, request):
        return self._water(request)

    def get(self, request):
        return self._water(request)

    def _water(self, request):
        raw = request.query_params.get('plant_id') or request.data.get('plant_id')
        try:
            plant_id = int(raw)
        except (TypeError, ValueError):
            return _no_store_response({'detail': 'Нужен plant_id.'}, status.HTTP_400_BAD_REQUEST)
        plant = household_plants_queryset().filter(pk=plant_id).first()
        if plant is None:
            return _no_store_response({'detail': 'Растение не найдено.'}, status.HTTP_404_NOT_FOUND)

        watered_at = timezone.now()
        day = local_date(watered_at)
        today = timezone.localdate()
        with transaction.atomic():
            plant = household_plants_queryset().select_for_update().get(pk=plant_id)
            existing = list(plant.waterings.all())
            if any(local_date(w.watered_at) == day for w in existing):
                return _no_store_response({'ok': True, 'detail': 'Уже полито сегодня.', 'already': True})
            if existing and day >= today:
                st = watering_status(plant)
                if st in ('ok', 'due_soon'):
                    return _no_store_response(
                        {'detail': 'Ещё рано поливать.'},
                        status.HTTP_400_BAD_REQUEST,
                    )
            event = WateringEvent.objects.create(
                user_plant=plant,
                watered_at=watered_at,
                watered_by=request.user,
            )
        return _no_store_response(
            {
                'ok': True,
                'already': False,
                'watering_id': event.id,
                'plant_id': plant.id,
                'name': plant.name,
            },
            status.HTTP_201_CREATED,
        )


class WidgetScriptableView(APIView):
    """Personalized Scriptable .js for the Home Screen widget."""

    authentication_classes = [QueryTokenAuthentication]
    permission_classes = [IsAuthenticated]

    def get(self, request):
        token = request.query_params.get('token') or ''
        if not token and getattr(request, 'auth', None) is not None:
            token = getattr(request.auth, 'key', '') or ''
        if not token:
            # TokenAuthentication sets request.auth to the Token instance.
            from rest_framework.authtoken.models import Token

            tok = Token.objects.filter(user=request.user).first()
            token = tok.key if tok else ''
        api_base = request.build_absolute_uri('/').rstrip('/')
        # Prefer public site URL when behind proxy.
        public = getattr(settings, 'PUBLIC_BASE_URL', '') or ''
        if public:
            api_base = public.rstrip('/')
        body = render_scriptable_widget(api_base=api_base, token=token, open_url=f'{api_base}/')
        resp = HttpResponse(body, content_type='text/plain; charset=utf-8')
        resp['Content-Disposition'] = 'inline; filename="nezaleika-scriptable.js"'
        resp['Cache-Control'] = 'no-store'
        return resp


class DashboardView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        plants = list(household_plants_queryset())
        counts = {'overdue': 0, 'due_today': 0, 'due_soon': 0, 'ok': 0}
        for p in plants:
            counts[watering_status(p)] += 1
        return Response({**counts, 'total': len(plants)})
