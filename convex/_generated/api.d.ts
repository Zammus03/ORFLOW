/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as accounts from "../accounts.js";
import type * as admin from "../admin.js";
import type * as auth from "../auth.js";
import type * as cases from "../cases.js";
import type * as clinical from "../clinical.js";
import type * as externals from "../externals.js";
import type * as prescriptions from "../prescriptions.js";
import type * as reports from "../reports.js";
import type * as studies from "../studies.js";
import type * as hospital from "../hospital.js";
import type * as notifications from "../notifications.js";
import type * as http from "../http.js";
import type * as lib_access from "../lib/access.js";
import type * as services from "../services.js";
import type * as setup from "../setup.js";
import type * as surgeries from "../surgeries.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  accounts: typeof accounts;
  admin: typeof admin;
  auth: typeof auth;
  cases: typeof cases;
  clinical: typeof clinical;
  externals: typeof externals;
  prescriptions: typeof prescriptions;
  reports: typeof reports;
  studies: typeof studies;
  hospital: typeof hospital;
  notifications: typeof notifications;
  http: typeof http;
  "lib/access": typeof lib_access;
  services: typeof services;
  setup: typeof setup;
  surgeries: typeof surgeries;
  users: typeof users;
}>;

export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
