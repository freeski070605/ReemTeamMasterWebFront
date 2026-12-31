import type { ReactNode } from "react";
import { createTournamentDraft } from "./Admin";

jest.mock("react-router-dom", () => ({
  Link: ({ children }: { children: ReactNode }) => children,
}), { virtual: true });

it("publishes newly created Cash Crown tournaments by default", () => {
  expect(createTournamentDraft().status).toBe("open");
});
