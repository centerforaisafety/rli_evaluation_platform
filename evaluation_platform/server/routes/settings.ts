import { Router } from 'express';
import fs from 'fs';
import path from 'node:path';
import config from '../config';


const router = Router();
const settingsPath = path.join(config.dataDir, 'settings.json');

// Default settings
const defaultSettings = {
  requiredCompletions: 1,
  viewMode: 'grid'
};

// Load settings from file
const loadSettings = () => {
  try {
    if (fs.existsSync(settingsPath)) {
      return JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    }
  } catch (error) {
    console.error('Error loading settings:', error);
  }
  return { ...defaultSettings };
};

// Save settings to file
const saveSettings = (settings: object) => {
  try {
    fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2));
    return true;
  } catch (error) {
    console.error('Error saving settings:', error);
    return false;
  }
};

// Get settings
router.get('/', (req, res) => {
  const settings = loadSettings();
  res.json(settings);
});

// Update settings
router.put('/', (req, res) => {
  try {
    const currentSettings = loadSettings();
    const updatedSettings = { ...currentSettings, ...req.body };
    
    // Validate requiredCompletions
    if (updatedSettings.requiredCompletions !== undefined) {
      const value = parseInt(updatedSettings.requiredCompletions);
      if (isNaN(value) || value < 1 || value > 10) {
        return void res.status(400).json({
          error: 'Invalid requiredCompletions value. Must be between 1 and 10.' 
        });
      }
      updatedSettings.requiredCompletions = value;
    }

    // Save settings
    if (!saveSettings(updatedSettings)) {
      return void res.status(500).json({
        error: 'Failed to save settings'
      });
    }

    res.json({
      success: true,
      settings: updatedSettings
    });
  } catch (error) {
    console.error('Error updating settings:', error);
    res.status(500).json({
      error: 'Failed to update settings' 
    });
  }
});

// Update specific setting
router.patch('/:key', (req, res) => {
  try {
    const { key } = req.params;
    const { value } = req.body;
    
    if (value === undefined) {
      return void res.status(400).json({
        error: 'Value is required' 
      });
    }
    
    const currentSettings = loadSettings();
    
    // Validate based on key
    if (key === 'requiredCompletions') {
      const numValue = parseInt(value);
      if (isNaN(numValue) || numValue < 1 || numValue > 10) {
        return void res.status(400).json({
          error: 'Invalid requiredCompletions value. Must be between 1 and 10.' 
        });
      }
      currentSettings[key] = numValue;
    } else {
      currentSettings[key] = value;
    }
    
    // Save settings
    if (!saveSettings(currentSettings)) {
      return void res.status(500).json({
        error: 'Failed to save settings'
      });
    }

    res.json({
      success: true,
      key,
      value: currentSettings[key],
      settings: currentSettings
    });
  } catch (error) {
    console.error('Error updating setting:', error);
    res.status(500).json({
      error: 'Failed to update setting' 
    });
  }
});

export default router;
