let cachedToken: string | null = null;
let tokenExpiration: number | null = null;

const API_AUTH_URL = process.env.API_AUTH_URL!;
const USERNAME = process.env.API_USERNAME!;
const PASSWORD = process.env.API_PASSWORD!;

export async function getApiToken(): Promise<string> {
  const now = Date.now();

  if (cachedToken && tokenExpiration && now < tokenExpiration - 60_000) {
    return cachedToken!;
  }

  try {
    const res = await fetch(API_AUTH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
    });

    const responseText = await res.text();

    if (!res.ok) {
      throw new Error(`Error obteniendo token. Status: ${res.status}`);
    }

    const data = JSON.parse(responseText);

    if (!data.token || !data.expiracion) {
      throw new Error("La respuesta de la API no contiene un token válido.");
    }

    cachedToken = data.token;
    tokenExpiration = new Date(data.expiracion).getTime();

    return cachedToken!;
  } catch (error) {
    console.error("Error en `getApiToken`:", error);
    throw new Error("No se pudo obtener el token de la API externa.");
  }
}
