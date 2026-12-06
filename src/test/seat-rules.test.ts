import { describe,it,expect } from 'vitest';
import { bookingInput,toggleSeat,remainingSelection,MAX_SEATS } from '@/features/seatly/data';
const eventId='11111111-1111-4111-8111-111111111111';
describe('Seatly booking rules',()=>{
 it('allows at most four selected seats',()=>{expect(MAX_SEATS).toBe(4);expect(toggleSeat(['A1','A2','A3','A4'],'A5',false)).toEqual(['A1','A2','A3','A4']);});
 it('removes a selected seat when selected again',()=>{expect(toggleSeat(['A1','A2'],'A1',false)).toEqual(['A2']);});
 it('does not select booked seats',()=>{expect(toggleSeat([],'A4',true)).toEqual([]);});
 it('requires at least one seat for confirmation',()=>{expect(bookingInput.safeParse({eventId,seats:[]}).success).toBe(false);expect(bookingInput.safeParse({eventId,seats:['A1']}).success).toBe(true);});
 it('rejects more than four seats in a confirmation',()=>{expect(bookingInput.safeParse({eventId,seats:['A1','A2','A3','A4','A5']}).success).toBe(false);});
 it('rejects duplicate seats in a confirmation',()=>{expect(bookingInput.safeParse({eventId,seats:['A1','A1']}).success).toBe(false);});
 it('limits valid labels to rows A–F and seats 1–10',()=>{for(const label of ['A1','F10'])expect(bookingInput.safeParse({eventId,seats:[label]}).success).toBe(true);for(const label of ['G1','A11','A0'])expect(bookingInput.safeParse({eventId,seats:[label]}).success).toBe(false);});
 it('keeps remaining available selections after a conflict',()=>{expect(remainingSelection(['A1','A2','A3'],[{label:'A1',booked:false},{label:'A2',booked:true},{label:'A3',booked:false}])).toEqual(['A1','A3']);});
 it('uses each event’s own availability',()=>{expect(remainingSelection(['A1'],[{label:'A1',booked:true}])).toEqual([]);expect(remainingSelection(['A1'],[{label:'A1',booked:false}])).toEqual(['A1']);});
});
