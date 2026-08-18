from markprobe_synthid.engine import _extract_detector_score


class FakeTensor:
    def __init__(self, value: float):
        self.value = value

    def detach(self):
        return self

    def cpu(self):
        return self

    def reshape(self, *_shape):
        return self

    def __getitem__(self, _index):
        return self

    def item(self):
        return self.value


class DetectorOutput:
    def __init__(self, value: float):
        self.posterior_probabilities = FakeTensor(value)


def test_extract_detector_score_from_tensor():
    assert _extract_detector_score(FakeTensor(0.91)) == 0.91


def test_extract_detector_score_from_tuple():
    assert _extract_detector_score((FakeTensor(0.82),)) == 0.82


def test_extract_detector_score_from_named_output():
    assert _extract_detector_score(DetectorOutput(0.73)) == 0.73
