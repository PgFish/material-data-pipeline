import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

export const CONFIG = {
  OCEANENGINE: {
    ACCESS_TOKEN: process.env.OCEAN_ACCESS_TOKEN || '',
    ADVERTISER_ID: process.env.OCEAN_ADVERTISER_ID || '',
    BASE_URL: 'https://api.oceanengine.com/open_api/v3.0'
  },
  METABASE: {
    SESSION_ID: process.env.METABASE_SESSION_ID || '',
    BASE_URL: 'https://metabase.yupaowang.com'
  },
  PATHS: {
    EXTERNAL_DATA: path.join(__dirname, '../data/input/external.xlsx'),
    INTERNAL_DATA: path.join(__dirname, '../data/input/internal.xlsx'),
    OUTPUT_DATA: path.join(__dirname, '../data/output/final_output.xlsx')
  }
};
