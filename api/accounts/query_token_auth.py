from rest_framework.authentication import TokenAuthentication


class QueryTokenAuthentication(TokenAuthentication):
    """Allow ?token=… for iOS Shortcuts (Authorization headers are easy to misconfigure)."""

    def authenticate(self, request):
        result = super().authenticate(request)
        if result:
            return result
        raw = request.query_params.get('token') or request.GET.get('token')
        if not raw:
            return None
        return self.authenticate_credentials(str(raw).strip())
