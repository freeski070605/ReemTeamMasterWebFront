import client from "../api/client";
import { createEmptyEvent, eventRepository, validateEventDraft } from "./reemEventAdmin";

jest.mock("../api/client", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), patch: jest.fn() },
}));

const post = client.post as jest.Mock;
const patch = client.patch as jest.Mock;

beforeEach(() => {
  post.mockReset();
  patch.mockReset();
});

it("allows optional dates to be empty and normalizes them before the API request", async () => {
  const event = createEmptyEvent("admin-id");
  post.mockResolvedValueOnce({ data: { ...event, id: "persisted-id" } });

  await eventRepository.save(event, true);

  expect(post).toHaveBeenCalledWith("/admin/rtc-events", expect.objectContaining({
    startTime: null,
    registrationOpenAt: null,
    registrationCloseAt: null,
  }));
});

it("rejects missing required values, invalid dates, and reversed registration windows", () => {
  const event = createEmptyEvent();

  expect(validateEventDraft({ ...event, name: " " })).toMatch(/event name/i);
  expect(validateEventDraft({ ...event, startTime: "not-a-date" })).toMatch(/valid event dates/i);
  expect(validateEventDraft({
    ...event,
    registrationOpenAt: "2030-01-02T00:00:00.000Z",
    registrationCloseAt: "2030-01-01T00:00:00.000Z",
  })).toMatch(/registration close/i);
  expect(validateEventDraft(event)).toBeNull();
});

it("normalizes cleared optional dates when editing an existing event", async () => {
  const event = { ...createEmptyEvent("admin-id"), id: "persisted-id", startTime: "2030-01-01T00:00:00.000Z" };
  patch.mockResolvedValueOnce({ data: { ...event, startTime: null } });

  await eventRepository.save({ ...event, startTime: "" }, false);

  expect(patch).toHaveBeenCalledWith("/admin/rtc-events/persisted-id", expect.objectContaining({
    startTime: null,
    registrationOpenAt: null,
    registrationCloseAt: null,
  }));
});
