// Run in mongosh connected to mongodb://127.0.0.1:57017/bloodbank.
// All operations below are read-only.
var reviewDb = db.getSiblingDB('bloodbank');
print('Donor document count');
print(reviewDb.donors.countDocuments({}));
print('Sample donor document');
printjson(reviewDb.donors.findOne({}));
print('Available, consenting donors grouped by blood group');
printjson(
  reviewDb.donors
    .aggregate([
      { $match: { available: true, consent_to_contact: true } },
      { $group: { _id: '$blood_group', donors: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ])
    .toArray(),
);
print('Indexes, including the GeoJSON 2dsphere index');
printjson(reviewDb.donors.getIndexes());
// Fixed demonstration coordinates: [longitude, latitude], distance in meters.
var nearFilter = {
  blood_group: 'O-',
  available: true,
  consent_to_contact: true,
  location: {
    $near: {
      $geometry: { type: 'Point', coordinates: [79.1333, 12.9249] },
      $maxDistance: 10000,
    },
  },
};
var nearMatches = reviewDb.donors.find(nearFilter).limit(100).toArray();
print('10 km matches');
printjson(nearMatches);
if (nearMatches.length === 0) {
  nearFilter.location.$near.$maxDistance = 25000;
  print('10 km empty: expanding to 25 km');
  printjson(reviewDb.donors.find(nearFilter).limit(100).toArray());
}
