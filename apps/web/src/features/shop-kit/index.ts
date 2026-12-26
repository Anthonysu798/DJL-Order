// Public surface of the shop-kit feature: the customer site's shared controls. The look is kit.css (loaded once by
// app/globals.css; its header lists every class). These components exist only where behaviour is shared: for everything
// else use the classes on plain elements, or a @maple/ui primitive for its behaviour.
export { KitDialog, type KitDialogProps } from "./KitDialog.tsx";
export { KitField, type KitFieldProps } from "./KitField.tsx";
export { KitSwitch, type KitSwitchProps } from "./KitSwitch.tsx";
