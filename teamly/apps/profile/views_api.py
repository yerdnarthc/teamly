from rest_framework import generics, permissions

from .models import Profile
from .serializers import ProfileSerializer


class ApiProfileView(generics.RetrieveUpdateAPIView):
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = ProfileSerializer

    def get_object(self):
        profile, _ = Profile.objects.select_related(
            "user", "user__microsoft_account"
        ).get_or_create(user=self.request.user)
        return profile
