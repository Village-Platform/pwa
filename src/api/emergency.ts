import { api } from "./client";
import type { EmergencyDirectoryDto, Envelope } from "./types";

// The emergency directory, kept offline by features/emergency/store.ts.
export const emergency = {
  emergencyNumbers: () => api<Envelope<EmergencyDirectoryDto>>("emergency_numbers"),
};
