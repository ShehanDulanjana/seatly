import { Fragment, type CSSProperties } from "react";
import { Armchair, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ROWS, type Seat } from "./data";

export function SeatMap({
  seats,
  selected = [],
  disabled = false,
  onSelect,
}: {
  seats: Seat[];
  selected?: string[];
  disabled?: boolean;
  onSelect?: (seat: Seat) => void;
}) {
  const columns = [...new Set(seats.map((seat) => Number(seat.label.slice(1))))].sort(
    (a, b) => a - b,
  );
  const rows = ROWS.filter((row) => seats.some((seat) => seat.label.startsWith(row)));
  const aisle = columns.length > 5;
  const style = {
    "--seat-count": columns.length,
    gridTemplateColumns: aisle
      ? `var(--seat-gutter) repeat(5, minmax(0, 1fr)) var(--seat-gutter) repeat(${columns.length - 5}, minmax(0, 1fr)) var(--seat-gutter)`
      : `var(--seat-gutter) repeat(${columns.length}, minmax(0, 1fr)) var(--seat-gutter)`,
  } as CSSProperties;
  const columnFor = (index: number) => index + (aisle && index >= 5 ? 3 : 2);

  if (!seats.length) return <p className="map-bottom">No seats are available for this event.</p>;

  return (
    <>
      <div className="stage">STAGE</div>
      <div className="seat-scroll">
        <div className="seat-grid" style={style}>
          {columns.map((number, index) => (
            <span
              key={number}
              className="seat-number"
              style={{ gridRow: 1, gridColumn: columnFor(index) }}
            >
              {number}
            </span>
          ))}
          {rows.map((row, index) => {
            const gridRow = index + 2;
            return (
              <Fragment key={row}>
                <span className="row-label" style={{ gridRow, gridColumn: 1 }}>
                  {row}
                </span>
                {columns.map((number, column) => {
                  const label = `${row}${number}`;
                  const seat = seats.find((seat) => seat.label === label);
                  if (!seat) return null;
                  const position = { gridRow, gridColumn: columnFor(column) };
                  if (!onSelect)
                    return (
                      <span key={label} className="seat seat-preview" style={position}>
                        {label}
                      </span>
                    );
                  const isSelected = selected.includes(label);
                  const status = seat.booked ? "booked" : isSelected ? "selected" : "available";
                  return (
                    <Button
                      key={label}
                      type="button"
                      variant="ghost"
                      className={`seat ${seat.booked ? "seat-booked" : isSelected ? "seat-selected" : ""}`}
                      style={position}
                      aria-label={`${label}, ${status}`}
                      aria-pressed={isSelected}
                      disabled={seat.booked || disabled}
                      onClick={() => onSelect(seat)}
                    >
                      {seat.booked ? <X /> : isSelected ? <Check /> : <Armchair />}
                      <span>{label}</span>
                    </Button>
                  );
                })}
                <span className="row-label" style={{ gridRow, gridColumn: -2 }}>
                  {row}
                </span>
              </Fragment>
            );
          })}
        </div>
      </div>
    </>
  );
}
