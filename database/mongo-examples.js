// Read-only mongosh examples on the bloodbank database.
// Index creation is performed automatically by server/models.mjs and db:init.
db.donors.getIndexes();
db.donors
  .find({
    blood_group: 'O-',
    available: true,
    consent_to_contact: true,
    location: {
      $near: {
        $geometry: { type: 'Point', coordinates: [79.1333, 12.9249] },
        $maxDistance: 10000,
      },
    },
  })
  .limit(100);
// If the 10 km result is empty, the application repeats with 25000 meters.
