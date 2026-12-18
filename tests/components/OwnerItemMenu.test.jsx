import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import OwnerItemMenu from "@/components/OwnerItemMenu.jsx";
import { S } from "@/lib/strings";

const open = (props = {}) =>
  render(
    <OwnerItemMenu
      label="خيارات"
      deleteTitle="تحذف؟"
      deleteBody="هيتحذف نهائيًا"
      onEdit={vi.fn()}
      onDelete={vi.fn()}
      {...props}
    />,
  );
const toggle = () => fireEvent.click(screen.getByRole("button", { name: "خيارات" }));

describe("OwnerItemMenu", () => {
  it("renders nothing without edit or delete", () => {
    const { container } = open({ onEdit: null, onDelete: null });
    expect(container).toBeEmptyDOMElement();
  });

  it("opens a menu with edit and delete", () => {
    open();
    const button = screen.getByRole("button", { name: "خيارات" });
    expect(button).toHaveAttribute("aria-haspopup", "menu");
    toggle();
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: S.edit })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: S.delete })).toBeInTheDocument();
  });

  it("calls onEdit and closes", () => {
    const onEdit = vi.fn();
    open({ onEdit });
    toggle();
    fireEvent.click(screen.getByRole("menuitem", { name: S.edit }));
    expect(onEdit).toHaveBeenCalled();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("asks before deleting, and deletes only after the confirm", () => {
    const onDelete = vi.fn();
    open({ onDelete });
    toggle();
    fireEvent.click(screen.getByRole("menuitem", { name: S.delete }));
    expect(onDelete).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", { name: "تحذف؟" });
    expect(dialog).toHaveTextContent("هيتحذف نهائيًا");
    fireEvent.click(screen.getByRole("button", { name: S.cancel }));
    expect(onDelete).not.toHaveBeenCalled();

    toggle();
    fireEvent.click(screen.getByRole("menuitem", { name: S.delete }));
    fireEvent.click(screen.getByRole("button", { name: S.delete }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("offers only edit when there is no delete", () => {
    open({ onDelete: null });
    toggle();
    expect(screen.getByRole("menuitem", { name: S.edit })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: S.delete })).not.toBeInTheDocument();
  });

  it("closes on Escape and on a click outside", () => {
    open();
    toggle();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    toggle();
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("shows a spinner in place of the button while busy", () => {
    open({ busy: true });
    expect(screen.queryByRole("button", { name: "خيارات" })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("does not let a click reach the card around it", () => {
    const onCard = vi.fn();
    render(
      <div onClick={onCard}>
        <OwnerItemMenu label="خيارات" onEdit={vi.fn()} />
      </div>,
    );
    toggle();
    expect(onCard).not.toHaveBeenCalled();
  });
});
