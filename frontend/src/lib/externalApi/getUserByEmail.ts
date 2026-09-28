import { getApiToken } from "../apiClient";

const API_BASE_URL = process.env.API_BASE_URL!;

export async function getUserByEmail(email: string) {
  const token = await getApiToken();

  const res = await fetch(`${API_BASE_URL}/user/getByEmail`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email }),
  });

  if (!res.ok) {
    throw new Error("No se pudo obtener el RUT del usuario");
  }

  return await res.json();
}
