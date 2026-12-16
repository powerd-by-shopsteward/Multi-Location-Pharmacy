import type { DrugSchedule, GstRate, Item, StorageCondition } from '../types/erp';

export interface IndianCatalogMedicine {
  sku: string;
  name: string;
  generic_name: string;
  manufacturer: string;
  category: string;
  hsn_code: string;
  gst_rate: GstRate;
  drug_schedule: DrugSchedule;
  storage_condition: StorageCondition;
  pack_unit: string;
  loose_unit: string;
  units_per_pack: number;
  allow_loose_sale: boolean;
  is_batch_tracked: boolean;
  indicative_mrp: number;
}

type TupleEntry = [
  sku: string,
  name: string,
  generic_name: string,
  manufacturer: string,
  category: string,
  hsn_code: string,
  gst_rate: GstRate,
  drug_schedule: DrugSchedule,
  storage_condition: StorageCondition,
  pack_unit: string,
  loose_unit: string,
  units_per_pack: number,
  allow_loose_sale: boolean,
  is_batch_tracked: boolean,
  indicative_mrp: number
];

const RAW_CATALOG: TupleEntry[] = [
  // Analgesics, Fever & Anti-inflammatory
  ['IND-DOLO650', 'Dolo 650 Tablet', 'Paracetamol IP 650mg', 'Micro Labs Ltd', 'Analgesic / Fever', '30049099', 12, 'OTC', 'Ambient', 'Strip', 'Tablet', 15, true, true, 33.75],
  ['IND-CALP500', 'Calpol 500 Tablet', 'Paracetamol IP 500mg', 'GlaxoSmithKline', 'Analgesic / Fever', '30049099', 12, 'OTC', 'Ambient', 'Strip', 'Tablet', 15, true, true, 16.5],
  ['IND-CALP650', 'Calpol 650 Tablet', 'Paracetamol IP 650mg', 'GlaxoSmithKline', 'Analgesic / Fever', '30049099', 12, 'OTC', 'Ambient', 'Strip', 'Tablet', 15, true, true, 31.5],
  ['IND-CRO650', 'Crocin Advance 500mg', 'Paracetamol 500mg Optizorb', 'Haleon / GSK', 'Analgesic / Fever', '30049099', 12, 'OTC', 'Ambient', 'Strip', 'Tablet', 20, true, true, 24.0],
  ['IND-COMBIFL', 'Combiflam Tablet', 'Ibuprofen 400mg + Paracetamol 325mg', 'Sanofi India', 'Analgesic / Fever', '30049099', 12, 'OTC', 'Ambient', 'Strip', 'Tablet', 20, true, true, 46.5],
  ['IND-ZERODOLP', 'Zerodol-P Tablet', 'Aceclofenac 100mg + Paracetamol 325mg', 'Ipca Laboratories', 'Ortho / Pain', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 10, true, true, 66.0],
  ['IND-ZERODOLSP', 'Zerodol-SP Tablet', 'Aceclofenac 100mg + Paracetamol 325mg + Serratiopeptidase 15mg', 'Ipca Laboratories', 'Ortho / Pain', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 10, true, true, 128.0],
  ['IND-HIFENACP', 'Hifenac-P Tablet', 'Aceclofenac 100mg + Paracetamol 325mg', 'Intas Pharmaceuticals', 'Ortho / Pain', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 99.0],
  ['IND-VOVERANSR', 'Voveran SR 100 Tablet', 'Diclofenac Sodium 100mg SR', 'Novartis / Dr. Reddy', 'Ortho / Pain', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 146.0],
  ['IND-DYNAPAR', 'Dynapar Tablet', 'Diclofenac 50mg + Paracetamol 325mg', 'Troikaa Pharma', 'Ortho / Pain', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 10, true, true, 85.0],
  ['IND-ULTRASET', 'Ultracet Tablet', 'Tramadol 37.5mg + Paracetamol 325mg', 'Janssen / J&J', 'Analgesic (H1)', '30049099', 12, 'H1', 'Ambient', 'Strip', 'Tablet', 15, false, true, 232.0],
  ['IND-MEFTALSP', 'Meftal-Spas Tablet', 'Mefenamic Acid 250mg + Dicyclomine 10mg', 'Blue Cross Labs', 'Antispasmodic', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 10, true, true, 54.0],
  ['IND-DROTINM', 'Drotin-M Tablet', 'Drotaverine 80mg + Mefenamic Acid 250mg', 'Walter Bushnell', 'Antispasmodic', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 10, true, true, 134.0],
  ['IND-NUCX90', 'Nucoxia 90 Tablet', 'Etoricoxib 90mg', 'Zydus Cadila', 'Ortho / Pain', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 245.0],

  // Antibiotics & Antimicrobials
  ['IND-AUG625', 'Augmentin 625 Duo Tablet', 'Amoxycillin 500mg + Clavulanic Acid 125mg', 'GlaxoSmithKline', 'Antibiotic', '30041020', 12, 'H', 'Cool & Dry', 'Strip', 'Tablet', 10, true, true, 201.7],
  ['IND-MOXCV625', 'Moxikind-CV 625 Tablet', 'Amoxycillin 500mg + Clavulanic Acid 125mg', 'Mankind Pharma', 'Antibiotic', '30041020', 12, 'H', 'Cool & Dry', 'Strip', 'Tablet', 10, true, true, 189.0],
  ['IND-CLAVAM625', 'Clavam 625 Tablet', 'Amoxycillin 500mg + Clavulanic Acid 125mg', 'Alkem Laboratories', 'Antibiotic', '30041020', 12, 'H', 'Cool & Dry', 'Strip', 'Tablet', 10, true, true, 204.0],
  ['IND-AZI500', 'Azithral 500 Tablet', 'Azithromycin IP 500mg', 'Alembic Pharma', 'Antibiotic', '30042034', 12, 'H', 'Ambient', 'Strip', 'Tablet', 5, true, true, 132.4],
  ['IND-AZEE500', 'Azee 500 Tablet', 'Azithromycin IP 500mg', 'Cipla Ltd', 'Antibiotic', '30042034', 12, 'H', 'Ambient', 'Strip', 'Tablet', 5, true, true, 131.0],
  ['IND-TAXIM200', 'Taxim-O 200 Tablet', 'Cefixime IP 200mg', 'Alkem Laboratories', 'Antibiotic (H1)', '30041090', 12, 'H1', 'Ambient', 'Strip', 'Tablet', 10, false, true, 118.0],
  ['IND-ZIFI200', 'Zifi 200 Tablet', 'Cefixime IP 200mg', 'FDC Limited', 'Antibiotic (H1)', '30041090', 12, 'H1', 'Ambient', 'Strip', 'Tablet', 10, false, true, 108.0],
  ['IND-CEFTUM500', 'Ceftum 500 Tablet', 'Cefuroxime Axetil 500mg', 'GlaxoSmithKline', 'Antibiotic (H1)', '30041090', 12, 'H1', 'Ambient', 'Strip', 'Tablet', 10, false, true, 445.0],
  ['IND-MONO1G', 'Monocef 1gm Injection', 'Ceftriaxone Sodium IP 1000mg', 'Aristo Pharma', 'Antibiotic (H1)', '30041090', 12, 'H1', 'Cool & Dry', 'Vial', 'Vial', 1, false, true, 67.5],
  ['IND-CIPRO500', 'Ciplox 500 Tablet', 'Ciprofloxacin IP 500mg', 'Cipla Ltd', 'Antibiotic', '30042099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 10, true, true, 48.0],
  ['IND-ZENFLOX', 'Zenflox-OZ Tablet', 'Ofloxacin 200mg + Ornidazole 500mg', 'Mankind Pharma', 'Antibiotic', '30042099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 10, true, true, 138.0],
  ['IND-NORFLOX', 'Norflox-TZ Tablet', 'Norfloxacin 400mg + Tinidazole 600mg', 'Cipla Ltd', 'Antibiotic', '30042099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 10, true, true, 112.0],
  ['IND-METR400', 'Metrogyl 400 Tablet', 'Metronidazole IP 400mg', 'JB Chemicals', 'Antibiotic', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 24.5],
  ['IND-DOXY100', 'Doxt-SL Capsule', 'Doxycycline 100mg + Lactic Acid Bacillus', 'Dr. Reddy Labs', 'Antibiotic', '30042020', 12, 'H', 'Cool & Dry', 'Strip', 'Capsule', 10, true, true, 96.0],
  ['IND-MONOCEF200', 'Monocef-O 200 Tablet', 'Cefpodoxime Proxetil 200mg', 'Aristo Pharma', 'Antibiotic (H1)', '30041090', 12, 'H1', 'Ambient', 'Strip', 'Tablet', 10, false, true, 162.0],
  ['IND-LEVO500', 'Levoflox 500 Tablet', 'Levofloxacin IP 500mg', 'Cipla Ltd', 'Antibiotic (H1)', '30042099', 12, 'H1', 'Ambient', 'Strip', 'Tablet', 10, false, true, 102.0],

  // Gastro, Acidity & Liver
  ['IND-PAND', 'Pan-D Capsule PR', 'Pantoprazole 40mg + Domperidone 30mg SR', 'Alkem Laboratories', 'Gastro', '30049099', 12, 'H', 'Cool & Dry', 'Strip', 'Capsule', 15, true, true, 210.0],
  ['IND-PAN40', 'Pan 40 Tablet', 'Pantoprazole IP 40mg', 'Alkem Laboratories', 'Gastro', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 155.0],
  ['IND-PANTOCIDD', 'Pantocid DSR Capsule', 'Pantoprazole 40mg + Domperidone 30mg', 'Sun Pharma', 'Gastro', '30049099', 12, 'H', 'Cool & Dry', 'Strip', 'Capsule', 15, true, true, 218.0],
  ['IND-OMEZ20', 'Omez 20 Capsule', 'Omeprazole IP 20mg', 'Dr. Reddy Labs', 'Gastro', '30049099', 12, 'H', 'Ambient', 'Strip', 'Capsule', 20, true, true, 64.0],
  ['IND-OMEZD', 'Omez-D Capsule', 'Omeprazole 20mg + Domperidone 10mg', 'Dr. Reddy Labs', 'Gastro', '30049099', 12, 'H', 'Ambient', 'Strip', 'Capsule', 15, true, true, 168.0],
  ['IND-RAZO20', 'Razo-D Capsule', 'Rabeprazole 20mg + Domperidone 30mg SR', 'Dr. Reddy Labs', 'Gastro', '30049099', 12, 'H', 'Ambient', 'Strip', 'Capsule', 15, true, true, 224.0],
  ['IND-RANTAC150', 'Rantac 150 Tablet', 'Ranitidine IP 150mg', 'JB Chemicals', 'Gastro', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 30, true, true, 42.0],
  ['IND-DIGENE', 'Digene Gel Mint 200ml', 'Magnesium Hydroxide + Simethicone + Al Hydroxide', 'Abbott India', 'Antacid', '30049099', 12, 'OTC', 'Ambient', 'Bottle', 'Bottle', 1, false, true, 148.0],
  ['IND-GELUSIL', 'Gelusil MPS Mint 200ml', 'Dimethicone + Magnesium Hydroxide Syrup', 'Pfizer India', 'Antacid', '30049099', 12, 'OTC', 'Ambient', 'Bottle', 'Bottle', 1, false, true, 138.0],
  ['IND-CREMAFFIN', 'Cremaffin Plus Syrup 225ml', 'Liquid Paraffin + Milk of Magnesia + Sodium Picosulfate', 'Abbott India', 'Laxative', '30049099', 12, 'OTC', 'Ambient', 'Bottle', 'Bottle', 1, false, true, 256.0],
  ['IND-DUPHALAC', 'Duphalac Oral Solution 150ml', 'Lactulose Solution USP 10g/15ml', 'Abbott India', 'Laxative', '30049099', 12, 'OTC', 'Ambient', 'Bottle', 'Bottle', 1, false, true, 189.0],
  ['IND-ONDEM4', 'Ondem-MD 4 Tablet', 'Ondansetron IP 4mg', 'Alkem Laboratories', 'Antiemetic', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 10, true, true, 54.0],
  ['IND-ECONORM', 'Econorm 250mg Sachet', 'Saccharomyces Boulardii 250mg', 'Dr. Reddy Labs', 'Probiotic', '30049099', 12, 'OTC', 'Cool & Dry', 'Sachet', 'Sachet', 1, false, true, 56.0],
  ['IND-ENTEROG', 'Enterogermina 5ml Respule', 'Bacillus Clausii Spores Suspension', 'Sanofi India', 'Probiotic', '30049099', 12, 'OTC', 'Ambient', 'Box', 'Vial', 10, true, true, 640.0],
  ['IND-LIV52', 'Liv.52 DS Tablet (60s)', 'Herbal Hepatoprotective Formulation', 'Himalaya Wellness', 'Liver Care', '30049011', 12, 'OTC', 'Ambient', 'Bottle', 'Bottle', 1, false, true, 210.0],
  ['IND-UDILIV300', 'Udiliv 300 Tablet', 'Ursodeoxycholic Acid IP 300mg', 'Solvay / Abbott', 'Liver Care', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 610.0],

  // Cardiac, Blood Pressure & Cholesterol
  ['IND-TELMA40', 'Telma 40 Tablet', 'Telmisartan IP 40mg', 'Glenmark Pharma', 'Cardiac / BP', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 224.0],
  ['IND-TELMA80', 'Telma 80 Tablet', 'Telmisartan IP 80mg', 'Glenmark Pharma', 'Cardiac / BP', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 345.0],
  ['IND-TELMAH', 'Telma-H Tablet', 'Telmisartan 40mg + Hydrochlorothiazide 12.5mg', 'Glenmark Pharma', 'Cardiac / BP', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 268.0],
  ['IND-TELMAAM', 'Telma-AM Tablet', 'Telmisartan 40mg + Amlodipine 5mg', 'Glenmark Pharma', 'Cardiac / BP', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 295.0],
  ['IND-AMLOKIND5', 'Amlokind-AT Tablet', 'Amlodipine 5mg + Atenolol 50mg', 'Mankind Pharma', 'Cardiac / BP', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 49.0],
  ['IND-STAMLO5', 'Stamlo 5 Tablet', 'Amlodipine Besilate IP 5mg', 'Dr. Reddy Labs', 'Cardiac / BP', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 30, true, true, 88.0],
  ['IND-METXL50', 'Metolar XR 50 Tablet', 'Metoprolol Succinate ER 50mg', 'Cipla Ltd', 'Cardiac / BP', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 122.0],
  ['IND-ECOSP75', 'Ecosprin 75 Tablet', 'Aspirin IP 75mg', 'USV Private Ltd', 'Cardiac / Blood Thinner', '30049099', 12, 'OTC', 'Ambient', 'Strip', 'Tablet', 14, true, true, 5.5],
  ['IND-CLOPITAB', 'Clopitab-A 75 Capsule', 'Clopidogrel 75mg + Aspirin 75mg', 'Lupin Ltd', 'Cardiac / Blood Thinner', '30049099', 12, 'H', 'Cool & Dry', 'Strip', 'Capsule', 15, true, true, 108.0],
  ['IND-ATORVA10', 'Atorva 10 Tablet', 'Atorvastatin IP 10mg', 'Zydus Cadila', 'Lipid / Cholesterol', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 92.0],
  ['IND-ATORVA20', 'Atorva 20 Tablet', 'Atorvastatin IP 20mg', 'Zydus Cadila', 'Lipid / Cholesterol', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 210.0],
  ['IND-ROSUVAS10', 'Rosuvas 10 Tablet', 'Rosuvastatin IP 10mg', 'Sun Pharma', 'Lipid / Cholesterol', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 232.0],
  ['IND-LASIX40', 'Lasix 40mg Tablet', 'Furosemide IP 40mg', 'Sanofi India', 'Diuretic', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 14.5],
  ['IND-CONCOR5', 'Concor 5 Tablet', 'Bisoprolol Fumarate 5mg', 'Merck Ltd', 'Cardiac / BP', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 10, true, true, 118.0],

  // Diabetes & Insulins
  ['IND-GLYCOMET500', 'Glycomet 500 SR Tablet', 'Metformin Hydrochloride SR 500mg', 'USV Private Ltd', 'Diabetes', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 20, true, true, 46.0],
  ['IND-GLYCOMETGP1', 'Glycomet-GP 1 Tablet', 'Glimepiride 1mg + Metformin 500mg SR', 'USV Private Ltd', 'Diabetes', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 154.0],
  ['IND-GLYCOMETGP2', 'Glycomet-GP 2 Tablet', 'Glimepiride 2mg + Metformin 500mg SR', 'USV Private Ltd', 'Diabetes', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 218.0],
  ['IND-AMARYL1', 'Amaryl 1mg Tablet', 'Glimepiride IP 1mg', 'Sanofi India', 'Diabetes', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 30, true, true, 152.0],
  ['IND-JANUMET', 'Janumet 50/500 Tablet', 'Sitagliptin 50mg + Metformin 500mg', 'MSD Pharma', 'Diabetes', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 412.0],
  ['IND-JALRA50', 'Jalra-M 50/500 Tablet', 'Vildagliptin 50mg + Metformin 500mg', 'Novartis India', 'Diabetes', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 340.0],
  ['IND-FORXIGA10', 'Forxiga 10mg Tablet', 'Dapagliflozin 10mg', 'AstraZeneca India', 'Diabetes', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 14, true, true, 780.0],
  ['IND-LANTUS', 'Lantus SoloStar 100IU/ml Pen', 'Insulin Glargine 3ml Prefilled Pen', 'Sanofi India', 'Insulin / Cold Chain', '30043110', 5, 'H', 'Cold Chain (2-8°C)', 'Pen', 'Pen', 1, false, true, 635.0],
  ['IND-MIXTARD30', 'Human Mixtard 30/70 40IU/ml Vial', 'Biphasic Isophane Insulin Injection 10ml', 'Novo Nordisk / Abbott', 'Insulin / Cold Chain', '30043110', 5, 'H', 'Cold Chain (2-8°C)', 'Vial', 'Vial', 1, false, true, 165.0],
  ['IND-NOVOMIX30', 'NovoMix 30 FlexPen 100IU/ml', 'Insulin Aspart + Protamine 3ml Pen', 'Novo Nordisk', 'Insulin / Cold Chain', '30043110', 5, 'H', 'Cold Chain (2-8°C)', 'Pen', 'Pen', 1, false, true, 1280.0],
  ['IND-THYRO50', 'Thyronorm 50mcg Tablet (120s)', 'Levothyroxine Sodium IP 50mcg', 'Abbott India', 'Thyroid', '30043919', 12, 'H', 'Cool & Dry', 'Bottle', 'Bottle', 1, false, true, 185.0],
  ['IND-THYRO25', 'Thyronorm 25mcg Tablet (120s)', 'Levothyroxine Sodium IP 25mcg', 'Abbott India', 'Thyroid', '30043919', 12, 'H', 'Cool & Dry', 'Bottle', 'Bottle', 1, false, true, 178.0],

  // Allergy, Cough, Cold & Respiratory
  ['IND-MONTAIRLC', 'Montair-LC Tablet', 'Montelukast 10mg + Levocetirizine 5mg', 'Cipla Ltd', 'Allergy / Respiratory', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 330.0],
  ['IND-MONTEKLC', 'Montek-LC Tablet', 'Montelukast 10mg + Levocetirizine 5mg', 'Sun Pharma', 'Allergy / Respiratory', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 298.0],
  ['IND-ALLEGRA120', 'Allegra 120mg Tablet', 'Fexofenadine Hydrochloride 120mg', 'Sanofi India', 'Anti-Allergic', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 10, true, true, 215.0],
  ['IND-OKACET', 'Okacet 10mg Tablet', 'Cetirizine Hydrochloride IP 10mg', 'Cipla Ltd', 'Anti-Allergic', '30049099', 12, 'OTC', 'Ambient', 'Strip', 'Tablet', 10, true, true, 21.0],
  ['IND-ATARAX25', 'Atarax 25mg Tablet', 'Hydroxyzine Hydrochloride IP 25mg', 'Dr. Reddy Labs', 'Anti-Allergic', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 92.0],
  ['IND-SINAREST', 'Sinarest New Tablet', 'Paracetamol + Phenylephrine + Chlorpheniramine', 'Centaur Pharma', 'Cold & Flu', '30049099', 12, 'OTC', 'Ambient', 'Strip', 'Tablet', 15, true, true, 118.0],
  ['IND-CHERICOF', 'Chericof Syrup 100ml', 'Dextromethorphan + Chlorpheniramine + Phenylephrine', 'Sun Pharma', 'Cough Syrup', '30049099', 12, 'H', 'Ambient', 'Bottle', 'Bottle', 1, false, true, 114.0],
  ['IND-ASCORILLS', 'Ascoril LS Syrup 100ml', 'Levosalbutamol + Ambroxol + Guaiphenesin', 'Glenmark Pharma', 'Cough Syrup', '30049099', 12, 'H', 'Ambient', 'Bottle', 'Bottle', 1, false, true, 128.0],
  ['IND-BENADRYL', 'Benadryl Cough Formula 150ml', 'Diphenhydramine + Ammonium Chloride', 'Johnson & Johnson', 'Cough Syrup', '30049099', 12, 'OTC', 'Ambient', 'Bottle', 'Bottle', 1, false, true, 149.0],
  ['IND-ASTHALIN', 'Asthalin 100mcg Inhaler', 'Salbutamol Sulphate 100mcg (200 MD)', 'Cipla Ltd', 'Asthma / Inhaler', '30049099', 12, 'H', 'Ambient', 'Inhaler', 'Inhaler', 1, false, true, 168.0],
  ['IND-FORACORT200', 'Foracort 200 Inhaler', 'Formoterol 6mcg + Budesonide 200mcg', 'Cipla Ltd', 'Asthma / Inhaler', '30043200', 12, 'H', 'Ambient', 'Inhaler', 'Inhaler', 1, false, true, 398.0],
  ['IND-BUDECORT05', 'Budecort 0.5mg Respule (5s)', 'Budesonide Nebuliser Suspension 2ml', 'Cipla Ltd', 'Nebuliser', '30043200', 12, 'H', 'Cool & Dry', 'Strip', 'Respule', 5, true, true, 129.0],
  ['IND-OTRIVIN', 'Otrivin Oxy Adult Nasal Spray 10ml', 'Oxymetazoline Hydrochloride 0.05%', 'Haleon / GSK', 'Nasal Care', '30049099', 12, 'OTC', 'Ambient', 'Bottle', 'Bottle', 1, false, true, 108.0],

  // CNS / Neuro / Psychiatric (Schedule H1 / H)
  ['IND-ALP025', 'Alprax 0.25 Tablet', 'Alprazolam IP 0.25mg', 'Torrent Pharmaceuticals', 'CNS / Sedative', '30049099', 12, 'H1', 'Ambient', 'Strip', 'Tablet', 15, false, true, 42.5],
  ['IND-ALP05', 'Alprax 0.5 Tablet', 'Alprazolam IP 0.5mg', 'Torrent Pharmaceuticals', 'CNS / Sedative', '30049099', 12, 'H1', 'Ambient', 'Strip', 'Tablet', 15, false, true, 76.0],
  ['IND-CLONOTRIL', 'Clonotril 0.5 Tablet', 'Clonazepam IP 0.5mg', 'Torrent Pharmaceuticals', 'CNS / Sedative', '30049099', 12, 'H1', 'Ambient', 'Strip', 'Tablet', 15, false, true, 54.0],
  ['IND-LEVIPIL500', 'Levipil 500 Tablet', 'Levetiracetam IP 500mg', 'Sun Pharma', 'Neurology', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 10, true, true, 146.0],
  ['IND-VERTIN16', 'Vertin 16 Tablet', 'Betahistine Dihydrochloride 16mg', 'Abbott India', 'Vertigo / ENT', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 325.0],
  ['IND-GABAPINNT', 'Gabapin NT Tablet', 'Gabapentin 400mg + Nortriptyline 10mg', 'Intas Pharmaceuticals', 'Neurology', '30049099', 12, 'H', 'Ambient', 'Strip', 'Tablet', 15, true, true, 390.0],

  // Vitamins, Calcium, Iron & Nutrition
  ['IND-SHELCAL', 'Shelcal 500 Tablet', 'Calcium 500mg + Vitamin D3 250IU', 'Torrent Pharmaceuticals', 'Supplement', '30049099', 12, 'OTC', 'Ambient', 'Strip', 'Tablet', 15, true, true, 144.3],
  ['IND-SHELCALHD', 'Shelcal HD Tablet', 'Calcium 500mg + Vitamin D3 500IU', 'Torrent Pharmaceuticals', 'Supplement', '30049099', 12, 'OTC', 'Ambient', 'Strip', 'Tablet', 15, true, true, 156.0],
  ['IND-BICOSULES', 'Becosules Capsule', 'Vitamin B-Complex + Vitamin C', 'Pfizer India', 'Multivitamin', '30045020', 12, 'OTC', 'Ambient', 'Strip', 'Capsule', 20, true, true, 54.5],
  ['IND-NEUROBION', 'Neurobion Forte Tablet', 'Vitamin B1 + B6 + B12', 'Procter & Gamble Health', 'Multivitamin', '30045020', 12, 'OTC', 'Ambient', 'Strip', 'Tablet', 30, true, true, 41.5],
  ['IND-LIMCEE', 'Limcee 500mg Chewable Tablet', 'Ascorbic Acid (Vitamin C) 500mg', 'Abbott India', 'Vitamin C', '30045090', 12, 'OTC', 'Ambient', 'Strip', 'Tablet', 15, true, true, 25.0],
  ['IND-UPRISE60K', 'Uprise-D3 60K Capsule', 'Cholecalciferol (Vitamin D3) 60,000 IU', 'Alkem Laboratories', 'Vitamin D3', '30045090', 12, 'OTC', 'Cool & Dry', 'Strip', 'Capsule', 8, true, true, 265.0],
  ['IND-EVION400', 'Evion 400 Capsule', 'Tocopheryl Acetate (Vitamin E) 400mg', 'Procter & Gamble Health', 'Vitamin E', '30045090', 12, 'OTC', 'Ambient', 'Strip', 'Capsule', 10, true, true, 79.0],
  ['IND-DEXORANGE', 'Dexorange Syrup 200ml', 'Ferric Ammonium Citrate + Folic Acid + Vit B12', 'Franco-Indian Pharma', 'Hematinic / Iron', '30045010', 12, 'OTC', 'Ambient', 'Bottle', 'Bottle', 1, false, true, 179.0],
  ['IND-AUTRIN', 'Autrin Capsule', 'Ferrous Fumarate + Folic Acid + Vit B12', 'Pfizer India', 'Hematinic / Iron', '30045010', 12, 'OTC', 'Ambient', 'Strip', 'Capsule', 30, true, true, 168.0],
  ['IND-ELECTRAL', 'Electral ORS Powder 21.8g Sachet', 'WHO Oral Rehydration Salts', 'FDC Limited', 'Hydration', '30049099', 12, 'OTC', 'Ambient', 'Sachet', 'Sachet', 1, false, true, 22.0],

  // Dermatology, Topicals & Eye/Ear
  ['IND-BETADINE', 'Betadine 10% Solution 100ml', 'Povidone-Iodine IP 10% w/v', 'Win-Medicare', 'Antiseptic', '30049099', 12, 'OTC', 'Ambient', 'Bottle', 'Bottle', 1, false, true, 134.0],
  ['IND-BETADINEOINT', 'Betadine 5% Ointment 20g', 'Povidone-Iodine IP 5% w/w', 'Win-Medicare', 'Antiseptic', '30049099', 12, 'OTC', 'Ambient', 'Tube', 'Tube', 1, false, true, 136.0],
  ['IND-SOFRAMYCIN', 'Soframycin Skin Cream 30g', 'Framycetin Sulphate 1% w/w', 'Encube / Sanofi', 'Topical Antibiotic', '30042099', 12, 'H', 'Ambient', 'Tube', 'Tube', 1, false, true, 62.0],
  ['IND-TBACT', 'T-Bact 2% Ointment 5g', 'Mupirocin IP 2% w/w', 'GlaxoSmithKline', 'Topical Antibiotic', '30042099', 12, 'H', 'Ambient', 'Tube', 'Tube', 1, false, true, 132.0],
  ['IND-CANDIDB', 'Candid-B Cream 20g', 'Clotrimazole 1% + Beclomethasone 0.025%', 'Glenmark Pharma', 'Antifungal', '30049099', 12, 'H', 'Ambient', 'Tube', 'Tube', 1, false, true, 152.0],
  ['IND-VOLINI75', 'Volini Pain Relief Gel 75g', 'Diclofenac Diethylamine + Linseed Oil + Menthol', 'Sun Pharma', 'Pain Relief Gel', '30049099', 12, 'OTC', 'Ambient', 'Tube', 'Tube', 1, false, true, 255.0],
  ['IND-OMNIGEL75', 'Omnigel 75g Tube', 'Diclofenac + Methyl Salicylate + Menthol', 'Cipla Ltd', 'Pain Relief Gel', '30049099', 12, 'OTC', 'Ambient', 'Tube', 'Tube', 1, false, true, 224.0],
  ['IND-REFRESH', 'Refresh Tears Eye Drops 10ml', 'Carboxymethylcellulose Sodium 0.5%', 'Allergan India', 'Eye Care', '30049099', 12, 'OTC', 'Ambient', 'Bottle', 'Bottle', 1, false, true, 165.0],
  ['IND-CIPLOXEYE', 'Ciplox Eye/Ear Drops 10ml', 'Ciprofloxacin 0.3% w/v', 'Cipla Ltd', 'Eye / Ear Care', '30042099', 12, 'H', 'Ambient', 'Bottle', 'Bottle', 1, false, true, 21.0],

  // Pediatrics
  ['IND-CALPOLSYP', 'Calpol 250mg/5ml Paediatric Syrup 60ml', 'Paracetamol IP 250mg Oral Suspension', 'GlaxoSmithKline', 'Pediatric Fever', '30049099', 12, 'OTC', 'Ambient', 'Bottle', 'Bottle', 1, false, true, 48.0],
  ['IND-AUGDUOSYP', 'Augmentin Duo Oral Suspension 30ml', 'Amoxycillin 200mg + Clavulanic Acid 28.5mg', 'GlaxoSmithKline', 'Pediatric Antibiotic', '30041020', 12, 'H', 'Cool & Dry', 'Bottle', 'Bottle', 1, false, true, 68.0],
  ['IND-AZI200SYP', 'Azithral XL 200 Liquid 15ml', 'Azithromycin 200mg/5ml Suspension', 'Alembic Pharma', 'Pediatric Antibiotic', '30042034', 12, 'H', 'Ambient', 'Bottle', 'Bottle', 1, false, true, 56.0],
  ['IND-NASIVIONPED', 'Nasivion Mini (Baby) Nasal Drops 10ml', 'Oxymetazoline Hydrochloride 0.01%', 'Procter & Gamble Health', 'Pediatric ENT', '30049099', 12, 'OTC', 'Ambient', 'Bottle', 'Bottle', 1, false, true, 88.0],

  // Diagnostics, Surgical & Consumables
  ['DEV-ACCU50', 'Accu-Chek Active 50 Test Strips', 'Blood Glucose Test Strips (Box of 50)', 'Roche Diabetes Care', 'Diagnostics', '38220090', 12, 'OTC', 'Cool & Dry', 'Box', 'Box', 1, false, true, 1099.0],
  ['DEV-ONETOUCH', 'OneTouch Select Plus 50 Strips', 'Blood Glucose Test Strips (Box of 50)', 'LifeScan', 'Diagnostics', '38220090', 12, 'OTC', 'Cool & Dry', 'Box', 'Box', 1, false, true, 1295.0],
  ['SUR-GLOVES', 'Sterile Latex Surgical Gloves (Pair)', 'Powder-Free Surgical Gloves Size 7.5', 'Ansell / Kanam', 'Surgical Consumables', '40151100', 12, 'OTC', 'Ambient', 'Pair', 'Pair', 1, false, false, 45.0],
  ['SUR-SYRINGE5', 'Dispovan 5ml Disposable Syringe', 'Sterile Single-Use Syringe with 24G Needle', 'HMD Healthcare', 'Surgical Consumables', '90183100', 12, 'OTC', 'Ambient', 'Piece', 'Piece', 1, false, false, 10.0],
  ['SUR-MICROPORE', '3M Micropore Surgical Tape 1 inch', 'Hypoallergenic Paper Tape 1x9.1m', '3M India', 'Surgical Consumables', '30059090', 12, 'OTC', 'Ambient', 'Roll', 'Roll', 1, false, false, 85.0],
  ['SUR-COTTON500', 'Absorbent Surgical Cotton Roll 500g', 'IP Grade Bleached Absorbent Cotton', 'Ramdev / Jaycot', 'Surgical Consumables', '30059010', 12, 'OTC', 'Ambient', 'Roll', 'Roll', 1, false, false, 240.0],
  ['SUR-HANSAPLAST', 'Hansaplast Washproof Bandages (100s)', 'Medicated First-Aid Adhesive Strips', 'Beiersdorf India', 'First Aid', '30051010', 12, 'OTC', 'Ambient', 'Box', 'Piece', 100, true, false, 250.0],
  ['SUR-DETTOL500', 'Dettol Antiseptic Liquid 550ml', 'Chloroxylenol IP 4.8% w/v', 'Reckitt Benckiser', 'Antiseptic', '30049099', 18, 'OTC', 'Ambient', 'Bottle', 'Bottle', 1, false, true, 215.0],
];

export const INDIAN_MEDICINE_CATALOG: IndianCatalogMedicine[] = RAW_CATALOG.map((r) => ({
  sku: r[0],
  name: r[1],
  generic_name: r[2],
  manufacturer: r[3],
  category: r[4],
  hsn_code: r[5],
  gst_rate: r[6],
  drug_schedule: r[7],
  storage_condition: r[8],
  pack_unit: r[9],
  loose_unit: r[10],
  units_per_pack: r[11],
  allow_loose_sale: r[12],
  is_batch_tracked: r[13],
  indicative_mrp: r[14],
}));

export function searchIndianMedicineCatalog(query: string, limit = 15): IndianCatalogMedicine[] {
  const q = query.trim().toLowerCase();
  if (!q) return INDIAN_MEDICINE_CATALOG.slice(0, limit);
  const scored: Array<{ entry: IndianCatalogMedicine; score: number }> = [];
  for (const entry of INDIAN_MEDICINE_CATALOG) {
    const nameL = entry.name.toLowerCase();
    const genL = entry.generic_name.toLowerCase();
    const mfgL = entry.manufacturer.toLowerCase();
    const skuL = entry.sku.toLowerCase();
    let score = 0;
    if (nameL === q || skuL === q) score = 100;
    else if (nameL.startsWith(q)) score = 80;
    else if (nameL.includes(q)) score = 60;
    else if (genL.includes(q)) score = 45;
    else if (mfgL.includes(q) || entry.category.toLowerCase().includes(q)) score = 25;
    if (score > 0) scored.push({ entry, score });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => s.entry);
}

export function catalogEntryToNewItem(
  entry: IndianCatalogMedicine,
  barcode = ''
): Omit<Item, 'id'> {
  return {
    sku: entry.sku,
    barcode: barcode.trim(),
    name: entry.name,
    generic_name: entry.generic_name,
    manufacturer: entry.manufacturer,
    category: entry.category,
    hsn_code: entry.hsn_code,
    gst_rate: entry.gst_rate,
    drug_schedule: entry.drug_schedule,
    storage_condition: entry.storage_condition,
    pack_unit: entry.pack_unit,
    loose_unit: entry.loose_unit,
    units_per_pack: entry.units_per_pack,
    allow_loose_sale: entry.allow_loose_sale,
    is_batch_tracked: entry.is_batch_tracked,
    reorder_level_godown: 40,
    reorder_level_shop: 10,
    is_ecommerce_listed: entry.drug_schedule !== 'H1' && entry.drug_schedule !== 'X',
  };
}
