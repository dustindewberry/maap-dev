from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as DjangoUserAdmin

from .models import User, AdminUser, SponsorCompanyUser


class AdminUserInline(admin.StackedInline):
    model = AdminUser
    extra = 0
    can_delete = True


class SponsorCompanyUserInline(admin.StackedInline):
    model = SponsorCompanyUser
    extra = 0
    can_delete = True
    autocomplete_fields = ("sponsor_company",)


@admin.register(User)
class UserAdmin(DjangoUserAdmin):
    model = User

    list_display = (
        "email",
        "username",
        "is_staff",
        "is_active",
        "is_admin_user",
        "is_sponsor_user",
    )
    search_fields = ("email", "username", "first_name", "last_name")
    ordering = ("email",)

    inlines = [AdminUserInline, SponsorCompanyUserInline]


@admin.register(AdminUser)
class AdminUserAdmin(admin.ModelAdmin):
    list_display = ("user", "is_superadmin", "created_at")
    search_fields = ("user__email", "user__username")


@admin.register(SponsorCompanyUser)
class SponsorCompanyUserAdmin(admin.ModelAdmin):
    list_display = ("user", "sponsor_company", "role", "is_active", "created_at")
    search_fields = ("user__email", "sponsor_company__company__name")
    list_filter = ("role", "is_active")
