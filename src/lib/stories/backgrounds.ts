// Story backgrounds, shared with Android: each a gradient from top to bottom, with white text.
// Fixed colours, not theme tokens, so a story looks the same everywhere.
const GRADIENTS = new Map<string, [string, string]>([
  ["green", ["#2E9E6B", "#14613F"]],
  ["teal", ["#1FA3A3", "#0E5F6B"]],
  ["blue", ["#3B82F6", "#1E3A8A"]],
  ["purple", ["#8B5CF6", "#4C1D95"]],
  ["pink", ["#EC4899", "#9D174D"]],
  ["red", ["#EF4444", "#991B1B"]],
  ["orange", ["#F59E0B", "#B45309"]],
  ["slate", ["#64748B", "#1E293B"]],
]);

/** In the picker's order; the first is the default. */
export const STORY_BACKGROUNDS: string[] = [...GRADIENTS.keys()];

/** [top, bottom]. An unknown name (a newer server) draws as green. */
export const storyGradient = (name: string): [string, string] => GRADIENTS.get(name) ?? GRADIENTS.get("green")!;
