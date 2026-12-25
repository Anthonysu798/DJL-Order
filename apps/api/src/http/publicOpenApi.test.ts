// The public OpenAPI document never mentions the staff console (specs/09 §1).
import { describe, expect, it } from "vitest";
import { publicOpenApi } from "./publicOpenApi.ts";

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const doc = {
  openapi: "3.1.0",
  paths: {
    "/v1/carts": { post: { tags: ["cart"], responses: { 200: { content: { "application/json": { schema: ref("Cart") } } } } } },
    "/v1/admin": { get: { tags: ["admin"] } },
    "/v1/admin/staff": { get: { tags: ["admin"], parameters: [{ $ref: "#/components/parameters/StaffId" }], responses: { 200: { content: { "application/json": { schema: ref("StaffList") } } } } } },
    "/v1/admin/orders/{id}/timeline": { get: { responses: { 200: { content: { "application/json": { schema: ref("Money") } } } } } },
    "/v1/administrators-guide": { get: {} },
  },
  components: {
    schemas: { Cart: { properties: { lines: { items: ref("Line") } } }, Line: { properties: { price: ref("Money") } }, Money: { type: "integer" }, StaffList: { properties: { staff: { items: ref("StaffRow") } } }, StaffRow: {} },
    parameters: { StaffId: { name: "id", in: "path" } },
    securitySchemes: { cookie: { type: "apiKey" } },
  },
};

describe("publicOpenApi", () => {
  it("drops every path under /v1/admin and keeps the rest", () => {
    expect(Object.keys(publicOpenApi(doc).paths)).toEqual(["/v1/carts", "/v1/administrators-guide"]);
  });
  it("drops what only the staff paths named, and keeps what a public path still reaches", () => {
    const { components } = publicOpenApi(doc);
    expect(Object.keys(components.schemas)).toEqual(["Cart", "Line", "Money"]);
    expect(components.parameters).toEqual({});
    expect(components.securitySchemes).toEqual(doc.components.securitySchemes);
    expect(JSON.stringify(publicOpenApi(doc))).not.toMatch(/admin\/|Staff/);
  });
  it("leaves a document without components or paths alone", () => {
    expect(publicOpenApi({ openapi: "3.1.0", paths: { "/healthz": {} } })).toEqual({ openapi: "3.1.0", paths: { "/healthz": {} } });
    expect(publicOpenApi({ openapi: "3.1.0" })).toEqual({ openapi: "3.1.0", paths: {} });
  });
});
