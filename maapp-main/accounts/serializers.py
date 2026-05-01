from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework import serializers

from accounts.models import AdminUser


User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("id", "email", "username", "first_name", "last_name", "is_staff")
        read_only_fields = ("id", "is_staff")


class AdminUserSerializer(serializers.ModelSerializer):
    user = UserSerializer(read_only=True)

    # write-only user creation fields
    email = serializers.EmailField(write_only=True)
    password = serializers.CharField(write_only=True, min_length=8)
    first_name = serializers.CharField(required=False, allow_blank=True, write_only=True)
    last_name = serializers.CharField(required=False, allow_blank=True, write_only=True)

    class Meta:
        model = AdminUser
        fields = (
            "id",
            "user",
            "is_superadmin",
            "email",
            "password",
            "first_name",
            "last_name",
        )
        read_only_fields = ("id", "user")

    @transaction.atomic
    def create(self, validated_data):
        email = validated_data.pop("email")
        password = validated_data.pop("password")
        first_name = validated_data.pop("first_name", "")
        last_name = validated_data.pop("last_name", "")

        user = User(
            email=email,
            username=email,
            first_name=first_name,
            last_name=last_name,
            is_staff=True,
        )
        user.set_password(password)
        user.save()

        admin_user = AdminUser.objects.create(user=user, **validated_data)
        return admin_user
