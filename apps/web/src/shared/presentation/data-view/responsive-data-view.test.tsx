// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { ResponsiveDataView } from "./responsive-data-view.tsx";

afterEach(cleanup);

describe("ResponsiveDataView", () => {
  const rows = [
    { id: "row-1", name: "Liga Norte" },
    { id: "row-2", name: "Copa Sur" },
  ] as const;

  it("renders both table and editorial mobile list containers with shared keys", () => {
    const { container } = render(
      <ResponsiveDataView
        getKey={(item) => item.id}
        items={rows}
        listLabel="Competiciones"
        renderMobileItem={(item) => <span>{item.name}</span>}
        renderTable={(items) => (
          <table>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>{item.name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      />,
    );

    expect(container.querySelector("[data-slot='responsive-data-view']")).toBeTruthy();
    expect(container.querySelector("[data-responsive-view='table']")).toBeTruthy();
    expect(container.querySelector("[data-responsive-view='list']")).toBeTruthy();

    const list = screen.getByRole("list", { name: "Competiciones" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(within(list).getByText("Liga Norte")).toBeTruthy();
    expect(within(list).getByText("Copa Sur")).toBeTruthy();
  });

  it("supports aria-labelledby and card surface framing", () => {
    render(
      <div>
        <h2 id="section-heading">Competiciones activas</h2>
        <ResponsiveDataView
          getKey={(item) => item.id}
          items={rows}
          listLabelledBy="section-heading"
          renderMobileItem={(item) => <span>{item.name}</span>}
          renderTable={() => <div />}
          surface="card"
        />
      </div>,
    );

    const list = screen.getByRole("list", { name: "Competiciones activas" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
  });
});
