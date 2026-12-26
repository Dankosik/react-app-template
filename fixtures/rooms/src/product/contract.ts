import { z } from 'zod';

export const day = z.object({
  building: z.enum(['quay', 'grove']),
  date: z.iso.date(),
});
export type Day = z.infer<typeof day>;

export const member = z.string().regex(/^[A-Za-z]+$/);
export const membership = z.object({ member: member.nullable(), choices: z.array(member) });

const slot = z.object({ room: z.string().min(1), time: z.iso.time({ precision: -1 }) });
export type Slot = z.infer<typeof slot>;
export const proposal = day.extend({ ...slot.shape, revision: z.int().nonnegative() }).strict();
export type Proposal = z.infer<typeof proposal>;

export const reservation = proposal.extend({ member, revision: z.int().positive() });
export type Reservation = z.infer<typeof reservation>;

export const availability = day.extend({
  rooms: z.array(
    z.object({
      name: z.string().min(1),
      seats: z.int().positive(),
      times: z.array(z.object({ time: slot.shape.time, available: z.boolean() })),
    }),
  ),
  mine: reservation.nullable(),
});

export function sameSlot(a: Slot | null, b: Slot) {
  return a?.room === b.room && a.time === b.time;
}
