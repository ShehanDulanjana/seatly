import { Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarDays, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { dateFor, timeFor, upcomingEventsOptions } from "./data";

import { EventCover } from "./event-cover";

export function UpcomingEvents({ excludeId }: { excludeId?: string }) {
  const { data } = useSuspenseQuery(upcomingEventsOptions());
  const events = data.filter((event) => event.id !== excludeId);
  const Heading = excludeId ? "h2" : "h1";
  return (
    <section>
      <div className="mb-5 flex items-center justify-between">
        <Heading className={excludeId ? "section-title" : "page-title"}>Upcoming events</Heading>
        <span className="text-xs text-muted-foreground">
          {events.length} {events.length === 1 ? "event" : "events"}
        </span>
      </div>
      {events.length ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          {events.map((event) => (
            <article key={event.id} className="event-card">
              <Link
                to="/events/$eventId"
                params={{ eventId: event.id }}
                aria-label={`View ${event.title}`}
              >
                <EventCover event={event} className="event-card-image" />
              </Link>
              <div className="event-card-content">
                <p className="eyebrow">{event.category}</p>
                <h3 className="event-card-title">{event.title}</h3>
                <div className="space-y-2">
                  <p className="event-meta">
                    <CalendarDays />
                    {dateFor(event.starts_at)} · {timeFor(event.starts_at)} SLST
                  </p>
                  <p className="event-meta">
                    <MapPin />
                    {event.venue}, {event.city}
                  </p>
                </div>
                <div className="event-card-footer">
                  <span className="free-tag">Free</span>
                  <Button variant="ghost" asChild size="sm" className="text-primary">
                    <Link to="/events/$eventId" params={{ eventId: event.id }}>
                      Choose seats <ArrowRight />
                    </Link>
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="map-panel p-8 text-muted-foreground">
          {excludeId
            ? "There are no other upcoming events."
            : "There are no upcoming events right now. Check back for new events."}
        </div>
      )}
    </section>
  );
}
