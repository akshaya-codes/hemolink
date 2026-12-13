import mongoose from 'mongoose';
import { BLOOD_TYPES } from './config.mjs';
const donorSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    blood_group: { type: String, enum: BLOOD_TYPES, required: true },
    phone: { type: String, required: true },
    location: {
      type: { type: String, enum: ['Point'], default: 'Point', required: true },
      coordinates: {
        type: [Number],
        required: true,
        validate: {
          validator: (v) =>
            v.length === 2 && v[0] >= -180 && v[0] <= 180 && v[1] >= -90 && v[1] <= 90,
          message: 'Coordinates must be [longitude, latitude].',
        },
      },
    },
    health_flags: {
      last_donated: Date,
      medications: { type: [String], default: [] },
      hemoglobin_level: { type: Number, min: 0, max: 30 },
      notes: { type: String, default: '' },
    },
    available: { type: Boolean, default: true },
    consent_to_contact: { type: Boolean, default: true },
    city: { type: String, default: 'Vellore' },
  },
  { timestamps: true, strict: true },
);
donorSchema.index({ location: '2dsphere' });
donorSchema.index({ blood_group: 1, available: 1 });
export function donorModel(connection) {
  return connection.models.Donor || connection.model('Donor', donorSchema);
}
