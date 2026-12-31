import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { toast } from "react-toastify";
import client from "../api/client";
import { AdminRoute } from "../components/layout/AdminRoute";
import AdminEvents from "./AdminEvents";
import AdminEventEdit from "./AdminEventEdit";
import { useAuthStore } from "../store/authStore";
import { ReemEvent } from "../utils/reemEventAdmin";

jest.mock(
  "react-router-dom",
  () => {
    const { TextDecoder, TextEncoder } = require("util");
    Object.defineProperty(global, "TextDecoder", { configurable: true, value: TextDecoder });
    Object.defineProperty(global, "TextEncoder", { configurable: true, value: TextEncoder });
    return jest.requireActual("../../node_modules/react-router-dom/dist/index.js");
  },
  { virtual: true },
);
jest.mock("react-router/dom", () => ({}), { virtual: true });

jest.mock("../api/client", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn() },
}));

jest.mock("react-toastify", () => ({
  toast: { success: jest.fn(), error: jest.fn() },
}));

const api = client as jest.Mocked<typeof client>;
let storedEvents: ReemEvent[] = [];

const renderAdminEvents = (initialPath = "/admin/events") => render(
  <MemoryRouter initialEntries={[initialPath]}>
    <Routes>
      <Route element={<AdminRoute />}>
        <Route path="/admin/events" element={<AdminEvents />} />
        <Route path="/admin/events/new" element={<AdminEventEdit />} />
      </Route>
    </Routes>
  </MemoryRouter>,
);

beforeEach(() => {
  storedEvents = [];
  jest.clearAllMocks();
  useAuthStore.setState({
    user: { _id: "admin-id", username: "Admin", email: "admin@example.com", role: "admin" },
    token: "admin-token",
    isAuthenticated: true,
    authReady: true,
  });
  api.get.mockImplementation(async () => ({ data: [...storedEvents] } as never));
  api.post.mockImplementation(async (_url, event) => {
    const saved = { ...(event as ReemEvent), id: "created-event-id" };
    storedEvents = [saved];
    return { data: saved } as never;
  });
});

afterEach(() => {
  useAuthStore.setState({ user: null, token: null, isAuthenticated: false });
});

it("navigates from Create Event to the rendered event builder through the admin route", async () => {
  renderAdminEvents();

  await waitFor(() => expect(screen.getByText("No RTC events yet.")).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Create Event" }));

  expect(await screen.findByRole("heading", { name: "Create Event" })).toBeInTheDocument();
  expect(screen.getByLabelText("Event name")).toBeInTheDocument();
  expect(screen.getByLabelText("Event type")).toBeInTheDocument();
  expect(screen.getByLabelText("Crib name/select")).toBeInTheDocument();
  expect(screen.getByLabelText("Hand limit")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Save Draft" })).toBeInTheDocument();
});

it("submits a new event by POST, returns to the list, and displays the created event", async () => {
  renderAdminEvents();

  await waitFor(() => expect(screen.getByText("No RTC events yet.")).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Create Event" }));
  await screen.findByRole("heading", { name: "Create Event" });
  fireEvent.change(screen.getByLabelText("Event name"), { target: { value: "Friday Test Event" } });
  fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));

  await waitFor(() => expect(api.post).toHaveBeenCalledWith(
    "/admin/rtc-events",
    expect.objectContaining({ name: "Friday Test Event", status: "draft", adminId: "admin-id" }),
  ));
  expect(await screen.findByRole("heading", { name: "Friday Test Event" })).toBeInTheDocument();
  expect(toast.success).toHaveBeenCalledWith("Friday Test Event saved as draft.");
});

it("reports API creation errors and keeps the event builder open", async () => {
  api.post.mockRejectedValueOnce({ response: { data: { message: "Event slug already exists." } } });
  renderAdminEvents("/admin/events/new");

  expect(await screen.findByRole("heading", { name: "Create Event" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));

  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Event slug already exists."));
  expect(screen.getByRole("heading", { name: "Create Event" })).toBeInTheDocument();
});
