import Icon from "../../components/Icon.jsx";
import type { EmergencyIconKey } from "./directory";

// The drawing for each server icon key: the same table as Android's ui/emergency/EmergencyContactIcon.kt.
const ICONS: Record<EmergencyIconKey, string> = {
  phone: "phoneOutline",
  ambulance: "medicalServices",
  police: "localPolice",
  fire: "localFireDepartment",
  hospital: "localHospital",
  station: "localPolice",
  electricity: "electricBolt",
  government: "bank",
  water: "waterDrop",
  gas: "gasMeter",
  sewage: "waterDrop",
  traffic: "traffic",
  highway: "traffic",
  child: "childCare",
  health: "medicalServices",
  support: "supportAgent",
  complaints: "reportProblem",
  telecom: "phoneOutline",
};

export default function EmergencyIcon({ icon, size }: { icon: EmergencyIconKey; size?: number }) {
  return <Icon name={ICONS[icon]} size={size} />;
}
