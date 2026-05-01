from rest_framework import mixins, viewsets

from conferences.models import ConferenceSponsorship
from conferences.serializers import ConferenceSponsorshipUpdateSerializer
from core.permissions import IsAdminOrStaff


class SponsorViewSet(
    mixins.UpdateModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet
):
    queryset = ConferenceSponsorship.objects.select_related(
        "sponsor_company__company", "sponsorship_level"
    )
    serializer_class = ConferenceSponsorshipUpdateSerializer
    permission_classes = (IsAdminOrStaff,)
