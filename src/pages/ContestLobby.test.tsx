import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import client from "../api/client";
import ContestLobby from "./ContestLobby";

jest.mock("../api/client", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

jest.mock("../store/authStore", () => ({
  useAuthStore: () => ({ user: null }),
}));

jest.mock("react-router-dom", () => ({
  Link: ({ children }: { children: React.ReactNode }) => children,
  useNavigate: () => jest.fn(),
  useSearchParams: () => [new URLSearchParams()],
}), { virtual: true });

const get = client.get as jest.Mock;

const publishedContest = {
  _id: "db-open",
  contestId: "contest-OPEN01",
  mode: "USD_CONTEST",
  entryFee: 10,
  playerCount: 2,
  prizePool: 19,
  platformFee: 1,
  status: "open",
  payoutStructure: [
    { rank: 1, amount: 10, percentage: 52.63 },
    { rank: 2, amount: 5, percentage: 26.32 },
  ],
  participants: [],
};

beforeEach(() => {
  get.mockReset();
  get.mockImplementation((path: string) => Promise.resolve({
    data: path === "/contests" ? [
      publishedContest,
      { ...publishedContest, _id: "db-draft", contestId: "contest-DRAFT1", status: "draft" },
    ] : [],
  }));
});

it("shows published Cash Crown buy-in, capacity, prize, and payout data, but not drafts", async () => {
  render(<ContestLobby />);

  expect(await screen.findAllByText("Cash Crown #OPEN01")).toHaveLength(2);
  expect(screen.getByText("Rank 1: $14.00")).toBeInTheDocument();
  expect(screen.getByText("Rank 2: $5.00")).toBeInTheDocument();
  expect(screen.getByText("0/2")).toBeInTheDocument();
  expect(screen.queryByText("Cash Crown #DRAFT1")).not.toBeInTheDocument();
  expect(screen.getByText("Open Seats")).toBeInTheDocument();
});

it("supports a manual refresh and refreshes again when the lobby regains focus", async () => {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  render(<ContestLobby />);
  await screen.findAllByText("Cash Crown #OPEN01");

  fireEvent.click(screen.getByRole("button", { name: /Refresh Tournaments/i }));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(4));

  fireEvent(window, new Event("focus"));
  await waitFor(() => expect(get).toHaveBeenCalledTimes(6));
});
