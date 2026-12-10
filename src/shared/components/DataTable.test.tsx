import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DataTable, type DataTableColumn } from "./DataTable";

interface Row {
  id: string;
  name: string;
  amount: number;
}

const columns: DataTableColumn<Row>[] = [
  {
    key: "name",
    header: "Name",
    sortable: true,
    render: (row) => row.name,
  },
  {
    key: "amount",
    header: "Amount",
    sortable: true,
    render: (row) => row.amount,
  },
];

describe("DataTable", () => {
  it("renders rows", () => {
    const rows: Row[] = [
      { id: "1", name: "Alpha", amount: 100 },
      { id: "2", name: "Beta", amount: 200 },
    ];

    render(<DataTable columns={columns} data={rows} rowKey={(r) => r.id} />);

    expect(screen.getByText("Alpha")).toBeInTheDocument();
    expect(screen.getByText("Beta")).toBeInTheDocument();
  });

  it("calls onSort when clicking a sortable column header", () => {
    const onSort = vi.fn();
    const rows: Row[] = [{ id: "1", name: "Alpha", amount: 100 }];

    render(
      <DataTable
        columns={columns}
        data={rows}
        rowKey={(r) => r.id}
        sortKey="name"
        sortOrder="asc"
        onSortChange={onSort}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Name/i }));
    expect(onSort).toHaveBeenCalledWith({ key: "name", direction: "asc" });
  });

  it("renders empty state when data is empty", () => {
    render(
      <DataTable
        columns={columns}
        data={[]}
        rowKey={(r) => r.id}
        emptyMessage="No records found"
      />,
    );

    expect(screen.getByText("No records found")).toBeInTheDocument();
  });
});
