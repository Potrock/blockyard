/** The same display radius for painted pickups and imported models, independent
 * of the artist's choice of working units. Heights are relative to the pickup. */
export const pickupScale = (radius: number) => 0.45 / Math.max(0.2, radius);
export const pickupBob = (time: number, id: number) => Math.sin(time * 2.5 + id) * 0.1;
export const pickupYaw = (time: number, id: number) => time * 1.8 + id;
