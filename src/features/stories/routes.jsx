import StoryCreate from "./StoryCreate";

export const routes = [
  // Full screen, without the tab bar.
  { path: "/stories/new", element: <StoryCreate />, guards: ["user"] },
];
