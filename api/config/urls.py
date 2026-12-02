from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from rest_framework.routers import DefaultRouter

from accounts.views import AvatarPhotoView, CsrfView, LoginView, LogoutView, MeView, NotificationPrefsView
from notifications.views import (
    CronPushView,
    PlantSnoozeView,
    PushNotifyPlantsView,
    PushStatusView,
    PushSubscribeView,
    PushTestView,
    PushTickView,
    SnoozeListView,
    VapidPublicKeyView,
)
from plants.views import (
    AgendaView,
    CalendarView,
    DashboardView,
    FeedWateringView,
    PlantPhotoView,
    PlantSpeciesListView,
    UserPlantViewSet,
    WateringDestroyView,
    WidgetCardsView,
    WidgetNextView,
    WidgetScriptableView,
    WidgetTextView,
    WidgetWaterView,
)

router = DefaultRouter()
router.register('plants', UserPlantViewSet, basename='plants')

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/csrf/', CsrfView.as_view()),
    path('api/auth/login', LoginView.as_view()),
    path('api/auth/logout', LogoutView.as_view()),
    path('api/me', MeView.as_view()),
    path('api/me/notification-prefs', NotificationPrefsView.as_view()),
    path('api/avatars/<int:pk>/<str:digest>.jpg', AvatarPhotoView.as_view()),
    path('api/species', PlantSpeciesListView.as_view()),
    path('api/feed/watering', FeedWateringView.as_view()),
    path('api/agenda', AgendaView.as_view()),
    path('api/calendar', CalendarView.as_view()),
    path('api/widget/next', WidgetNextView.as_view()),
    path('api/widget/text', WidgetTextView.as_view()),
    path('api/widget/cards', WidgetCardsView.as_view()),
    path('api/widget/water', WidgetWaterView.as_view()),
    path('api/widget/scriptable.js', WidgetScriptableView.as_view()),
    path('api/dashboard', DashboardView.as_view()),
    path('api/waterings/<int:pk>', WateringDestroyView.as_view()),
    path('api/photos/<int:pk>/<str:digest>.jpg', PlantPhotoView.as_view()),
    path('api/push/vapid-public-key', VapidPublicKeyView.as_view()),
    path('api/push/status', PushStatusView.as_view()),
    path('api/push/subscribe', PushSubscribeView.as_view()),
    path('api/push/test', PushTestView.as_view()),
    path('api/push/notify-urgent', PushNotifyPlantsView.as_view()),
    path('api/push/cron', CronPushView.as_view()),
    path('api/push/tick', PushTickView.as_view()),
    path('api/snoozes', SnoozeListView.as_view()),
    path('api/plants/<int:pk>/snooze', PlantSnoozeView.as_view()),
    path('api/', include(router.urls)),
]

urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
