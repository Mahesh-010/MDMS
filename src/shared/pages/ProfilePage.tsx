import { useEffect, useState } from "react";
import { useAuth } from "../../auth/context/useAuth";
import API from "../../services/http";
import type { User } from "../types";

export default function ProfilePage() {
  const { user, updateUser } = useAuth();
  const userId = user?.id;

  const [profile, setProfile] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadProfile() {
      if (!userId) {
        setError("No authenticated user found.");
        setIsLoading(false);
        return;
      }

      try {
        const response = await API.get<User>(`/users/${userId}`);
        setProfile(response.data);
        updateUser({ name: response.data.name });
      } catch {
        setError("Unable to load your profile. Please try again.");
      } finally {
        setIsLoading(false);
      }
    }

    loadProfile();
  }, [userId, updateUser]);

  if (isLoading) {
    return (
      <section>
        <p>Loading profile...</p>
      </section>
    );
  }

  if (error || !profile) {
    return (
      <section>
        <p role="alert">{error || "Profile not found."}</p>
      </section>
    );
  }

  const roleName = {
    enterprise: "Enterprise Administrator",
    zoneAdmin: "Zone Administrator",
    customer: "Customer",
  }[profile.role];

  return (
    <section className="profile-page">
      <div className="profile-page-heading">
        <div>
          <p>Account</p>
          <h1>My Profile</h1>
          <span>View your personal and account information.</span>
        </div>
      </div>

      <div className="profile-overview">
        <div className="profile-overview-avatar">
          {profile.name.charAt(0).toUpperCase()}
        </div>
        <div>
          <h2>{profile.name}</h2>
          <p>{profile.email}</p>
          <span className="profile-role-badge">{roleName}</span>
        </div>
      </div>

      <div className="profile-details-card">
        <h2>Personal Information</h2>

        <div className="profile-details-grid">
          <div>
            <span>Full Name</span>
            <strong>{profile.name}</strong>
          </div>

          <div>
            <span>Email Address</span>
            <strong>{profile.email}</strong>
          </div>

          <div>
            <span>Account Role</span>
            <strong>{roleName}</strong>
          </div>

          <div>
            <span>Account Status</span>
            <strong>{profile.status}</strong>
          </div>

          <div>
            <span>Street</span>
            <strong>{profile.address.street}</strong>
          </div>

          <div>
            <span>City</span>
            <strong>{profile.address.city}</strong>
          </div>

          <div>
            <span>State</span>
            <strong>{profile.address.state}</strong>
          </div>

          <div>
            <span>Postal Code</span>
            <strong>{profile.address.postalCode}</strong>
          </div>

          <div>
            <span>Country</span>
            <strong>{profile.address.country}</strong>
          </div>
        </div>
      </div>
    </section>
  );
}
