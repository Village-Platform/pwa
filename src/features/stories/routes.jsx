import StoryCreate from "./StoryCreate";
import StoryViewer from "./StoryViewer";

export const routes = [
  // Full screen, without the tab bar.
  { path: "/stories/new", element: <StoryCreate />, guards: ["user"] },
  { path: "/stories/:authorId", element: <StoryViewer />, guest: true },
];
