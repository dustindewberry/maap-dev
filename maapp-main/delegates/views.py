from rest_framework import mixins, viewsets

from core.permissions import IsAdminOrStaff
from delegates.models import ConferenceDelegate, Delegate
from delegates.serializers import (
    ConferenceDelegateUpdateSerializer,
    DelegateUpdateSerializer,
)


class DelegateViewSet(mixins.UpdateModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    queryset = Delegate.objects.select_related("company").all()
    serializer_class = DelegateUpdateSerializer
    permission_classes = (IsAdminOrStaff,)


class ConferenceDelegateViewSet(
    mixins.UpdateModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet
):
    queryset = ConferenceDelegate.objects.select_related(
        "conference",
        "delegate",
        "track",
    ).all()
    serializer_class = ConferenceDelegateUpdateSerializer
    permission_classes = (IsAdminOrStaff,)
