import { Ambulance } from '../models/ambulance.model.js';
import { getIO } from '../events/socket.js';

export const getAmbulances = async (req, res) => {
  try {
    const { status } = req.query;
    const filter = {};
    if (status) filter.status = status;

    const ambulances = await Ambulance.find(filter)
      .populate('activeIncidentId')
      .populate('assignedHospitalId');
    return res.status(200).json({ success: true, count: ambulances.length, ambulances });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const updateAmbulanceStatus = async (req, res) => {
  try {
    const { status, activeIncidentId, assignedHospitalId, patientHandoverNotes } = req.body;
    const ambulance = await Ambulance.findById(req.params.id);

    if (!ambulance) {
      return res.status(404).json({ success: false, message: 'Ambulance not found' });
    }

    if (status) ambulance.status = status;
    if (activeIncidentId !== undefined) ambulance.activeIncidentId = activeIncidentId || null;
    if (assignedHospitalId !== undefined) ambulance.assignedHospitalId = assignedHospitalId || null;
    if (patientHandoverNotes) ambulance.patientHandoverNotes = patientHandoverNotes;

    await ambulance.save();

    try {
      const io = getIO();
      io.emit('ambulance:status_updated', ambulance);
    } catch (e) {}

    return res.status(200).json({ success: true, message: 'Ambulance status updated.', ambulance });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const updateAmbulanceLocation = async (req, res) => {
  try {
    const { longitude, latitude } = req.body;
    const ambulance = await Ambulance.findById(req.params.id);

    if (!ambulance) {
      return res.status(404).json({ success: false, message: 'Ambulance not found' });
    }

    ambulance.currentLocation = {
      type: 'Point',
      coordinates: [Number(longitude), Number(latitude)],
      updatedAt: new Date()
    };

    await ambulance.save();

    try {
      const io = getIO();
      io.emit('ambulance:location_updated', {
        ambulanceId: ambulance._id,
        coordinates: [Number(longitude), Number(latitude)]
      });
    } catch (e) {}

    return res.status(200).json({ success: true, message: 'Location updated.' });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Create Ambulance for Hospital
 */
export const createHospitalAmbulance = async (req, res) => {
  try {
    const { vehicleNumber, driverName, driverPhone, paramedicName, ambulanceType, assignedHospitalId, coordinates } = req.body;

    const hospitalId = assignedHospitalId || req.user?.hospitalId || req.user?.organizationId;
    const defaultCoords = coordinates || [77.221, 28.542];

    const ambulance = await Ambulance.create({
      vehicleNumber: vehicleNumber.trim().toUpperCase(),
      driverName: (driverName || 'Unassigned').trim(),
      driverPhone: (driverPhone || 'N/A').trim(),
      paramedicName: (paramedicName || 'N/A').trim(),
      ambulanceType: ambulanceType || 'ALS',
      status: 'AVAILABLE',
      assignedHospitalId: hospitalId,
      currentLocation: {
        type: 'Point',
        coordinates: defaultCoords
      }
    });

    try {
      const io = getIO();
      io.emit('ambulance:registered', ambulance);
    } catch (e) {}

    return res.status(201).json({ success: true, message: 'Ambulance registered to hospital fleet.', ambulance });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Dispatch Ambulance to Emergency Incident
 */
export const dispatchHospitalAmbulance = async (req, res) => {
  try {
    const { ambulanceId, incidentId } = req.body;

    const ambulance = await Ambulance.findById(ambulanceId);
    if (!ambulance) {
      return res.status(404).json({ success: false, message: 'Ambulance not found' });
    }

    ambulance.status = 'DISPATCHED';
    ambulance.activeIncidentId = incidentId;
    await ambulance.save();

    // Update Incident status to DISPATCHED and link ambulance
    try {
      const { Incident } = await import('../models/incident.model.js');
      const inc = await Incident.findById(incidentId);
      if (inc) {
        inc.status = 'DISPATCHED';
        inc.activeUnits.push({
          unitId: ambulance._id,
          unitIdentifier: ambulance.vehicleNumber,
          departmentType: 'AMBULANCE',
          status: 'DISPATCHED'
        });
        await inc.save();
        const io = getIO();
        io.emit('incident:updated', inc);
      }
    } catch (e) {}

    try {
      const io = getIO();
      io.emit('ambulance:dispatched', { ambulanceId, incidentId });
    } catch (e) {}

    return res.status(200).json({ success: true, message: 'Ambulance dispatched to incident location.', ambulance });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update Hospital Ambulance & Driver Details (Hospital Only)
 */
export const updateHospitalAmbulance = async (req, res) => {
  try {
    const { id } = req.params;
    const { vehicleNumber, driverName, driverPhone, paramedicName, ambulanceType } = req.body;

    const ambulance = await Ambulance.findById(id);
    if (!ambulance) {
      return res.status(404).json({ success: false, message: 'Ambulance not found' });
    }

    if (vehicleNumber) ambulance.vehicleNumber = vehicleNumber.trim().toUpperCase();
    if (driverName) ambulance.driverName = driverName.trim();
    if (driverPhone) ambulance.driverPhone = driverPhone.trim();
    if (paramedicName) ambulance.paramedicName = paramedicName.trim();
    if (ambulanceType) ambulance.ambulanceType = ambulanceType;

    await ambulance.save();

    try {
      const io = getIO();
      io.emit('ambulance:status_updated', ambulance);
    } catch (e) {}

    return res.status(200).json({
      success: true,
      message: 'Ambulance & driver details updated.',
      ambulance
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Delete Hospital Ambulance (Hospital Only)
 */
export const deleteHospitalAmbulance = async (req, res) => {
  try {
    const { id } = req.params;
    const ambulance = await Ambulance.findByIdAndDelete(id);
    if (!ambulance) {
      return res.status(404).json({ success: false, message: 'Ambulance not found' });
    }
    return res.status(200).json({ success: true, message: `Ambulance ${ambulance.vehicleNumber} deleted.` });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

