import type { FoodPlace } from "../../api/types";
import { prefersReducedMotion } from "../motion";
import { glides, movedSideways, pointAlong, ridePath } from "./tracking";

/** A little under the 15 seconds between two answers, so the scooter keeps moving. */
export const RIDE_MS = 12_000;
const FRAME_MS = 50;

/** What draws the scooter and the way ahead of it (TrackingMap). */
export interface ScooterCanvas {
  /** Null: no scooter on the map. */
  place(at: FoodPlace | null): void;
  face(east: boolean): void;
  route(points: readonly FoodPlace[]): void;
}

/** Rides the scooter from one position to the next along the streets (Android TrackingMap's ScooterMotion). */
export class ScooterMotion {
  /** Where the scooter is drawn now: on its way to the last position it was given. */
  shown: FoodPlace | null = null;
  /** The line on the map: the way ahead of where the scooter set out from. */
  drawnRoute: readonly FoodPlace[] = [];
  #east = false;
  /** Where it last turned, or could have: a step between two frames is too short to tell a turn by. */
  #turnedAt: number | null = null;
  #ride: ReturnType<typeof setInterval> | undefined;
  #canvas: ScooterCanvas;

  constructor(canvas: ScooterCanvas) {
    this.#canvas = canvas;
  }

  show(driver: FoodPlace | null, route: readonly FoodPlace[]) {
    this.stop();
    const from = this.shown;
    if (!driver || !from || !glides(from, driver) || prefersReducedMotion()) {
      this.#place(driver);
      this.#draw(route);
      return;
    }
    const path = ridePath(from, this.drawnRoute, driver);
    // The new route starts where the ride ends. Until then the old one stays under the scooter, unless
    // there is none any more: that can be to protect another customer.
    if (!route.length) this.#draw(route);
    const start = Date.now();
    this.#ride = setInterval(() => {
      const done = Math.min(1, (Date.now() - start) / RIDE_MS);
      const at = pointAlong(path, done);
      this.#place(at);
      if (done < 1) return;
      this.stop();
      this.#draw(route);
    }, FRAME_MS);
  }

  /** Stops where it is; `show` rides on from there. */
  stop() {
    clearInterval(this.#ride);
  }

  #place(at: FoodPlace | null) {
    this.shown = at;
    this.#canvas.place(at);
    if (at) this.#turn(at.lng);
  }

  #turn(lng: number) {
    this.#turnedAt ??= lng;
    if (!movedSideways(this.#turnedAt, lng)) return;
    const east = lng > this.#turnedAt;
    this.#turnedAt = lng;
    if (east === this.#east) return;
    this.#east = east;
    this.#canvas.face(east);
  }

  #draw(route: readonly FoodPlace[]) {
    this.drawnRoute = route;
    this.#canvas.route(route);
  }
}
