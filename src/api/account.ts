import { api } from "./client";
import type { AuthResult, Envelope, User, UserUpdate } from "./types";

export interface RegisterInput {
  name: string;
  phone: string;
  email?: string;
  password: string;
  password_confirmation: string;
}

// Sign-in and the signed-in user's own account.
export const account = {
  login: (phone: string, password: string) =>
    api<Envelope<AuthResult>>("auth/login", { method: "POST", body: { phone, password } }),
  register: (user: RegisterInput) => api<Envelope<AuthResult>>("auth/register", { method: "POST", body: { user } }),
  me: () => api<Envelope<User>>("me"),
  /** After a password change the reply carries `meta.token`: the only token that still works. */
  updateMe: (user: UserUpdate) => api<Envelope<User>>("me", { method: "PATCH", body: { user } }),
  changePassword: (password: string, password_confirmation: string) =>
    api<Envelope<User>>("me", { method: "PATCH", body: { user: { password, password_confirmation } } }),
  deleteAccount: (password: string) => api<null>("me", { method: "DELETE", body: { password } }),
  /** PNG/JPEG/WEBP up to 2 MB (the server reads the type from the bytes). Answers with the user. */
  uploadAvatar: (image: Blob, fileName = "avatar.jpg") => {
    const form = new FormData();
    form.append("avatar", image, fileName);
    return api<Envelope<User>>("me/avatar", { method: "PUT", body: form });
  },
  /** Fine without a picture too. Answers with the user. */
  deleteAvatar: () => api<Envelope<User>>("me/avatar", { method: "DELETE" }),
};
