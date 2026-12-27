import React, { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Button } from "../components/ui/Button";
import { EventRecapView } from "../components/events/EventRecapView";
import { ReemEvent, eventRepository } from "../utils/reemEventAdmin";

const EventResults: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const [event] = useState<ReemEvent | null>(() => (slug ? eventRepository.get(slug) : null));

  if (!event || event.createdBy === "seed-admin") return (
    <section className="rt-panel-strong mx-auto max-w-3xl rounded-3xl p-8 text-center">
      <h1 className="rt-page-title text-2xl">Results unavailable</h1>
      <p className="my-4 text-white/70">No published event results are available for this link.</p>
      <Link to="/tables"><Button variant="secondary">Back to Lobby</Button></Link>
    </section>
  );

  return <EventRecapView event={event} />;
};

export default EventResults;
