import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { createEmptyEvent } from "../../utils/reemEventAdmin";
import { EventForm } from "./EventForm";

it("submits the selected event status and disables duplicate saves while pending", async () => {
  const onSubmit = jest.fn().mockResolvedValue(undefined);
  render(<EventForm event={createEmptyEvent("admin-id")} onSubmit={onSubmit} pending={false} />);

  fireEvent.click(screen.getByRole("button", { name: "Schedule Event" }));

  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(
    expect.objectContaining({ name: "Friday Night Reem" }),
    "scheduled",
  ));

  const pendingSubmit = jest.fn().mockResolvedValue(undefined);
  render(<EventForm event={createEmptyEvent("admin-id")} onSubmit={pendingSubmit} pending />);
  expect(screen.getAllByRole("button", { name: "Saving..." })).toHaveLength(3);
  screen.getAllByRole("button", { name: "Saving..." }).forEach((button) => expect(button).toBeDisabled());
});

it("shows a validation error instead of sending an invalid event", () => {
  const onSubmit = jest.fn().mockResolvedValue(undefined);
  render(<EventForm event={createEmptyEvent("admin-id")} onSubmit={onSubmit} pending={false} />);

  fireEvent.change(screen.getByLabelText("Event name"), { target: { value: "   " } });
  fireEvent.click(screen.getByRole("button", { name: "Open Registration" }));

  expect(screen.getByRole("alert")).toHaveTextContent("Enter an event name.");
  expect(onSubmit).not.toHaveBeenCalled();
});
