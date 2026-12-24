// @vitest-environment jsdom
// The parts of the customer pages: names, states and focus (docs/DESIGN.md, "Customer site").
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Blank, CardMark, CheckRow, ChoiceSegments, ConfirmDialog, Notice, RadioRows, Section, Sheet, SwitchRow } from "./index.ts";

afterEach(cleanup);

describe("payment page parts", () => {
  it("have no axe violations", async () => {
    const { container } = render(
      <main>
        <h1>Payment</h1>
        <Section title="Cards" description="Kept for next time" actions={<button type="button">Edit</button>}>
          <CardMark brand="visa" /><CardMark brand="unionpay" />
          <SwitchRow label="Allow" name="Allow with Visa" hint="You still tap Pay" checked onChange={() => undefined} />
          <CheckRow label="Send me offers" hint="Stop any time" checked={false} onChange={() => undefined} />
          <RadioRows label="Card" rows={[{ value: "a", label: "Visa", note: "Expires 08/28" }, { value: "b", label: "Other" }]} value="a" onChange={() => undefined} />
          <ChoiceSegments label="Tip" rows={[{ value: "0", label: "None" }, { value: "10", label: "10%" }]} value="0" onChange={() => undefined} />
          <Blank title="Nothing yet" body="Orders show up here." action={<button type="button">Find food</button>} />
          <Notice tone="danger" role="alert">The card was declined</Notice>
        </Section>
      </main>,
    );
    const r = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(r.violations.map((v) => v.id)).toEqual([]);
  });

  it("a click on the words flips the switch, and arrow keys move through a strip of choices", async () => {
    const flip = vi.fn();
    const pick = vi.fn();
    const user = userEvent.setup();
    render(<><SwitchRow label="Allow" checked={false} onChange={flip} /><ChoiceSegments label="Tip" rows={[{ value: "0", label: "None" }, { value: "10", label: "10%" }]} value="0" onChange={pick} /></>);
    await user.click(screen.getByText("Allow"));
    expect(flip).toHaveBeenCalledWith(true);
    screen.getByRole("radio", { name: "None" }).focus();
    await user.keyboard("{ArrowRight>}"); // held: Radix picks the next one while the key is down
    await waitFor(() => { expect(pick).toHaveBeenCalledWith("10"); });
    await user.keyboard("{/ArrowRight}");
  });

  it("a flat sheet is a named dialog that Escape closes", async () => {
    const change = vi.fn();
    render(<Sheet open plain onOpenChange={change} title="Milk tea" description="With pearls" closeLabel="Close" footer={<button type="button">Add</button>}>Size</Sheet>);
    expect(screen.getByRole("dialog", { name: "Milk tea" }).className).toContain("m-plain");
    await userEvent.setup().keyboard("{Escape}");
    expect(change).toHaveBeenCalledWith(false);
  });

  it("a sheet that is sending can't be closed by Escape, a click beside it or the X; afterwards it can", async () => {
    const change = vi.fn();
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    const sheet = (busy: boolean, plain: boolean) => <Sheet open plain={plain} busy={busy} onOpenChange={change} title="Stop orders" closeLabel="Close">Sending</Sheet>;
    for (const plain of [true, false]) {
      const { rerender, unmount } = render(sheet(true, plain));
      await user.keyboard("{Escape}");
      await user.click(screen.getByRole("button", { name: "Close" }));
      await user.click(document.querySelector("[data-state=open].fixed.inset-0") ?? document.body);
      expect(change).not.toHaveBeenCalled();
      rerender(sheet(false, plain));
      await user.keyboard("{Escape}");
      expect(change).toHaveBeenCalledWith(false);
      change.mockClear();
      unmount();
    }
  });

  it("a final question starts on the safe answer, ignores a click beside it, and gives the focus back", async () => {
    const act = vi.fn();
    function Page() {
      const [open, setOpen] = useState(false);
      return <><button type="button" onClick={() => { setOpen(true); }}>Remove Visa</button><ConfirmDialog open={open} onOpenChange={setOpen} title="Remove Visa?" body="It stops working." keepLabel="Keep card" actionLabel="Remove" onAction={act} /></>;
    }
    const user = userEvent.setup({ pointerEventsCheck: 0 });
    render(<Page />);
    await user.click(screen.getByRole("button", { name: "Remove Visa" }));
    expect(screen.getByRole("alertdialog", { name: "Remove Visa?" })).toBeTruthy();
    await waitFor(() => { expect(document.activeElement?.textContent).toBe("Keep card"); });
    await user.click(document.body);
    expect(screen.queryByRole("alertdialog")).not.toBeNull();
    await user.keyboard("{Escape}");
    await waitFor(() => { expect(screen.queryByRole("alertdialog")).toBeNull(); });
    expect(document.activeElement?.textContent).toBe("Remove Visa");
    expect(act).not.toHaveBeenCalled();
  });
});
