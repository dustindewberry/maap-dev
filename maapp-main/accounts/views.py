from rest_framework import viewsets

from accounts.models import AdminUser
from accounts.serializers import AdminUserSerializer
from core.permissions import IsAdminOrStaff


class AdminUserViewSet(viewsets.ModelViewSet):
    queryset = AdminUser.objects.select_related("user").all()
    serializer_class = AdminUserSerializer
    permission_classes = (IsAdminOrStaff,)

    def get_queryset(self):
        return (
            super()
            .get_queryset()
            .select_related("user")
            .order_by("user__email")
        )
