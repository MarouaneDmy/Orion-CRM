import { beforeEach, describe, expect, it, vi } from "vitest";

// Instance axios simulée : aucun appel réseau
const http = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("axios", () => ({ default: { create: vi.fn(() => http) } }));

import axios from "axios";
import { contactService } from "../../services/contactService";
import { organizationService } from "../../services/organizationService";

beforeEach(() => {
  http.get.mockReset();
  http.post.mockReset();
  http.put.mockReset();
  http.delete.mockReset();
});

it("crée les clients HTTP sur l'URL de l'API, en JSON", () => {
  // VITE_API_URL vient du fichier .env local s'il existe, sinon l'URL relative /api est utilisée
  expect(axios.create).toHaveBeenCalledWith({
    baseURL: import.meta.env.VITE_API_URL || "/api",
    headers: { "Content-Type": "application/json" },
  });
});

describe.each([
  { name: "contactService", service: contactService, url: "/contacts" },
  {
    name: "organizationService",
    service: organizationService,
    url: "/organizations",
  },
])("$name", ({ service, url }) => {
  it("appelle les bonnes routes et renvoie les données", async () => {
    http.get.mockResolvedValue({ data: "données" });
    http.post.mockResolvedValue({ data: "créé" });
    http.put.mockResolvedValue({ data: "modifié" });
    http.delete.mockResolvedValue({});

    await expect(service.getAll()).resolves.toBe("données");
    await expect(service.getById("42")).resolves.toBe("données");
    await expect(service.getStats()).resolves.toBe("données");
    await expect(service.create({ name: "x" } as never)).resolves.toBe("créé");
    await expect(service.update("42", { name: "y" } as never)).resolves.toBe(
      "modifié",
    );
    await expect(service.delete("42")).resolves.toBeUndefined();

    expect(http.get.mock.calls.map((c) => c[0])).toEqual([
      url,
      `${url}/42`,
      `${url}/stats`,
    ]);
    expect(http.post).toHaveBeenCalledWith(url, { name: "x" });
    expect(http.put).toHaveBeenCalledWith(`${url}/42`, { name: "y" });
    expect(http.delete).toHaveBeenCalledWith(`${url}/42`);
  });

  it("propage les erreurs de l'API", async () => {
    http.get.mockRejectedValue(new Error("Network Error"));

    await expect(service.getAll()).rejects.toThrow("Network Error");
  });
});
