type GeoRequest = {
  headers: Record<string, string | string[] | undefined>
}

type GeoResponse = {
  setHeader: (name: string, value: string) => void
  status: (code: number) => GeoResponse
  json: (body: unknown) => void
}

function headerCountry(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value
  const country = typeof raw === 'string' ? raw.trim().toUpperCase() : ''
  return /^[A-Z]{2}$/.test(country) ? country : 'MX'
}

export default function handler(req: GeoRequest, res: GeoResponse) {
  res.setHeader('Cache-Control', 'no-store')
  res.status(200).json({ country: headerCountry(req.headers['x-vercel-ip-country']) })
}
