import unittest

from src.etl.transform import summarize, transform
from tests.helpers import sample


class ETLTests(unittest.TestCase):
    def test_domain_boundaries_and_imputation(self):
        raw = sample()
        raw.loc[:4, "showers"] = [0, 5, 10, 20, 20.1]
        raw.loc[0, "precipitation_probability"] = 10
        raw.loc[:3, "vapour_pressure_deficit"] = [0.39, 0.4, 1.2, 2.0]
        clean = transform(raw)
        self.assertEqual(clean.shape, (288, 26))
        self.assertEqual(clean.iloc[24].precipitation_probability, 60)
        self.assertEqual(clean.iloc[0].dew_point_2m, 25)
        self.assertEqual(raw.iloc[0].dew_point_2m, 26)
        self.assertEqual(clean.iloc[:5].rain_intensity_category.nunique(), 5)
        self.assertEqual(clean.iloc[1].vpd_stress_category, clean.iloc[2].vpd_stress_category)
        self.assertEqual(summarize(clean).jam_hujan_lebat.sum(), 2)
