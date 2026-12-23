import itertools
import random
import unittest
from pathlib import Path
from unittest.mock import patch

from blood_anything.cases import generate, load, types_of

MIN, MAX = -(2**31), 2**31 - 1


class ValidationTests(unittest.TestCase):
    def read_json(self, text):
        with patch.object(Path, "read_text", return_value=text):
            return load(Path("cases.json"))

    def test_valid_cases(self):
        cases = self.read_json(
            r'[[true,-2147483648,""],[false,2147483647,"\ud83d\ude42"]]'
        )
        self.assertEqual(cases, [[True, MIN, ""], [False, MAX, "🙂"]])
        self.assertEqual(types_of(cases), ["bool", "i64", "str"])

    def test_invalid_json_or_matrix(self):
        for text in (
            "",
            "[",
            "null",
            "{}",
            "1",
            "[]",
            "[[]]",
            "[1]",
            '["x"]',
            "[[1],[]]",
            "[[1],[1,2]]",
            "[[1,2],[1]]",
            "[[1],[true]]",
            "[[false],[0]]",
            '[[1],["1"]]',
            "[[null]]",
            "[[{}]]",
            "[[[]]]",
            "[[1.0]]",
            "[[NaN]]",
            "[[2147483648]]",
            "[[-2147483649]]",
            r'[["a\u0000b"]]',
            r'[["\ud800"]]',
            r'[["\udfff"]]',
            "[" * 2000,
        ):
            with self.subTest(text=text), self.assertRaises(ValueError):
                self.read_json(text)

    def test_direct_calls_also_validate(self):
        for cases in (
            None,
            [],
            [()],
            [[None]],
            [["\0"]],
            [["\ud800"]],
            [[MAX + 1]],
            [[1], [False]],
        ):
            with self.subTest(cases=cases):
                with self.assertRaises(ValueError):
                    types_of(cases)
                with self.assertRaises(ValueError):
                    generate(cases, 0, 1)


class GenerationTests(unittest.TestCase):
    def check_probes(self, cases, count, seed=123):
        fresh, near = generate(cases, count, seed)
        self.assertLessEqual(len(fresh), count)
        self.assertLessEqual(len(near), count)
        probes = fresh + near
        self.assertEqual(types_of(cases + probes), types_of(cases))
        self.assertEqual(len(set(map(tuple, probes))), len(probes))
        self.assertTrue(set(map(tuple, probes)).isdisjoint(map(tuple, cases)))
        for probe in near:
            self.assertTrue(
                any(sum(a != b for a, b in zip(probe, row)) == 1 for row in cases)
            )
        return fresh, near

    def test_reproducible_and_no_side_effects(self):
        cases = [[True, MIN, "abc"], [False, MAX, "猫"], [True, MIN, "abc"]]
        original = [row.copy() for row in cases]
        state = random.getstate()
        fresh, near = self.check_probes(cases, 50, -5)
        self.assertEqual((len(fresh), len(near)), (50, 50))
        self.assertEqual((fresh, near), generate(cases, 50, -5))
        self.assertNotEqual((fresh, near), generate(cases, 50, 6))
        self.assertEqual(cases, original)
        self.assertEqual(state, random.getstate())

    def test_edge_values(self):
        fresh, near = self.check_probes([[False, 500, "example"]], 24)
        self.assertEqual({row[0] for row in fresh}, {False, True})
        self.assertTrue({MIN, MAX, -1, 0, 1} <= {row[1] for row in fresh})
        self.assertTrue(
            {"", "0", "9", "-1", "!", "é", "🙂"} <= {row[2] for row in fresh}
        )
        self.assertIn([True, 500, "example"], near)
        self.assertIn([False, 499, "example"], near)
        self.assertIn([False, 501, "example"], near)

    def test_single_column_extremes(self):
        for value in (MIN, MAX, "", "🙂"):
            with self.subTest(value=value):
                fresh, near = self.check_probes([[value]], 20)
                self.assertEqual((len(fresh), len(near)), (20, 20))

    def test_exhaust_small_bool_domains(self):
        for width in range(1, 6):
            domain = list(itertools.product([False, True], repeat=width))
            for prefix in (1, len(domain) - 1, len(domain)):
                cases = [list(row) for row in domain[:prefix]]
                with self.subTest(width=width, prefix=prefix):
                    fresh, near = self.check_probes(cases, 10**9)
                    self.assertEqual(
                        set(map(tuple, fresh + near)), set(domain[prefix:])
                    )

    def test_wide_bool_domain_is_lazy(self):
        fresh, near = self.check_probes([[False] * 100], 10)
        self.assertEqual((len(fresh), len(near)), (10, 10))

    def test_count_and_seed(self):
        self.assertEqual(generate([[1]], 0, 0), ([], []))
        for count, seed in (
            (-1, 0),
            (1.0, 0),
            (False, 0),
            (1, "seed"),
            (1, True),
            (1, None),
        ):
            with self.subTest(count=count, seed=seed), self.assertRaises(ValueError):
                generate([[1]], count, seed)
