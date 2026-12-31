import { useRtcEvent } from "../utils/reemEventAdmin";
import React from "react";
import { Navigate, useParams } from "react-router-dom";
import { EventRecapView } from "../components/events/EventRecapView";

const AdminEventRecap: React.FC = () => {
  const { eventId } = useParams<{ eventId: string }>();
  const { event, state } = useRtcEvent(eventId, true);
  if (state) return <p role="status">{state}</p>;

  if (!event) return <Navigate to="/admin/events" replace />;

  return <EventRecapView event={event} admin />;
};

export default AdminEventRecap;
