// Public surface of the shop-states feature: the screens a customer meets instead of a page. Each works inside the
// customer frame (it hides the frame, as the design draws it alone) and, with `standalone`, outside it.
export { NotFoundView, type NotFoundViewProps } from "./NotFoundView.tsx";
export { SignInGate, type SignInGateProps } from "./SignInGate.tsx";
export { SomethingWrongView, type SomethingWrongViewProps } from "./SomethingWrongView.tsx";
export { TooManyView, type TooManyViewProps } from "./TooManyView.tsx";
export { isDashboard } from "./useKeepTrying.ts";
