export function distanceKm(from, to) {
  const r = (n) => (n * Math.PI) / 180;
  const [lon1, lat1] = from,
    [lon2, lat2] = to;
  const a =
    Math.sin(r(lat2 - lat1) / 2) ** 2 +
    Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lon2 - lon1) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}
export async function findNearbyDonors(Donor, hospital, bloodType, radius = 10) {
  const coordinates = [hospital.longitude, hospital.latitude];
  const matches = await Donor.find({
    blood_group: bloodType,
    available: true,
    consent_to_contact: true,
    location: { $near: { $geometry: { type: 'Point', coordinates }, $maxDistance: radius * 1000 } },
  })
    .limit(100)
    .lean()
    .maxTimeMS(5000);
  return matches.map((d) => ({
    ...d,
    _id: d._id.toString(),
    distance_km: Number(distanceKm(coordinates, d.location.coordinates).toFixed(2)),
  }));
}
export async function matchWithExpansion(Donor, hospital, bloodType) {
  let donors = await findNearbyDonors(Donor, hospital, bloodType, 10);
  let radius_km = 10;
  if (!donors.length) {
    radius_km = 25;
    donors = await findNearbyDonors(Donor, hospital, bloodType, 25);
  }
  return { donors, radius_km, expanded: radius_km === 25 };
}
