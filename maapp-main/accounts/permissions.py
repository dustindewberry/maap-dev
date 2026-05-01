from rest_framework.permissions import BasePermission

from accounts.sponsor_access import get_sponsor_user, sponsor_user_can_access_conference


class IsSponsorUser(BasePermission):
    """
    Allows access only to active sponsor users.
    """

    message = "You must be an active sponsor user."

    def has_permission(self, request, view):
        return get_sponsor_user(request.user) is not None


class CanAccessSponsorConference(BasePermission):
    """
    Object-level permission for Conference access.
    """

    message = "You do not have access to this conference."

    def has_object_permission(self, request, view, obj):
        return sponsor_user_can_access_conference(request.user, obj)
