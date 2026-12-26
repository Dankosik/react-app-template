import * as z from 'zod/mini';

export const day = z.object({
  building: z.enum(['quay', 'grove']),
  date: z.iso.date(),
});
export type Day = z.infer<typeof day>;

export const member = z.string().check(z.regex(/^[A-Za-z]+$/));
export const membership = z.object({ member: z.nullable(member), choices: z.array(member) });

const slot = z.object({ room: z.string().check(z.minLength(1)), time: z.iso.time({ precision: -1 }) });
export type Slot = z.infer<typeof slot>;
export const proposal = z.strictObject({
  ...day.shape,
  ...slot.shape,
  revision: z.int().check(z.nonnegative()),
});
export type Proposal = z.infer<typeof proposal>;

export const reservation = z.extend(proposal, { member, revision: z.int().check(z.positive()) });
export type Reservation = z.infer<typeof reservation>;

export const availability = z.extend(day, {
  rooms: z.array(
    z.object({
      name: z.string().check(z.minLength(1)),
      seats: z.int().check(z.positive()),
      times: z.array(z.object({ time: slot.shape.time, available: z.boolean() })),
    }),
  ),
  mine: z.nullable(reservation),
});

export function sameSlot(a: Slot | null, b: Slot) {
  return a?.room === b.room && a.time === b.time;
}
