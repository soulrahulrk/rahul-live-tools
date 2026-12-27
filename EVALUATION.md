# Model and dataset notes

See [Issue Radar](RADAR.md) for the independent GitBugs training run, temporal benchmark and transfer results.

## Production IPL models

[Training code and report](https://github.com/soulrahulrk/ipl-prediction/tree/3e8ef3c/models) use Cricsheet regulation games. Two histogram gradient boosters fit 184,998 states from 779 matches through April 2026. On 7,452 states from 31 matches in May 2026, combined score MAE was 14.92 runs and RMSE 21.01 runs. Batting-side win accuracy was 71.69%, Brier score 0.180. States within each game are correlated. Later chase states can be much easier. The score regressor can overshoot a chase target, so only first-innings totals appear in the UI. The pace comparison extrapolates runs per legal ball to 120 balls. No player, venue, live feed or revised-target support.

In the trusted training environment with scikit-learn 1.7.2, run `python training/export_ipl.py ../repos/ipl-prediction` from this repo. It checks model hashes and compares both exported models with native predictions across every held-out state before writing JSON. Run `node tests/innings.mjs` against production or set BASE_URL for a local build.

## Legacy completed-over API

The IPL JSON artifacts came from a free Google Colab CPU session using Python 3.13.18, scikit-learn 1.6.1 and NumPy 2.4.6. The run imported only public data archives. [Exact measurements, version information and input hashes](models/metrics.json) accompany the [training script](training/train.py). Results are specific to these splits. Production uses Python arithmetic over the exported weights, without downloading models at request time.

## Innings

This product uses data from [Cricsheet](https://cricsheet.org/downloads/), available under the [Open Data Commons Attribution License](https://opendatacommons.org/licenses/by/1-0/). See the [licensing notice](https://cricsheet.org/article/licensing-and-venues-registry/). The archive at training time contained 1,243 IPL match files, through May 31, 2026. The script aggregates runs and wickets at completed overs 5–19. It skips matches with a result method, incomplete first innings without ten wickets, nonstandard over limits and penalty or target fields on the first innings.

**Split and model.** The 1,064 matches before 2025 train separate ridge regressions for each completed over. Each uses current runs, wickets and squared wickets to predict remaining runs, floored at zero. All states from a match stay on the same side of the date cutoff. The 142 held-out matches supply 2,112 states.

| Method | MAE in runs | RMSE in runs |
|---|---:|---:|
| Current run rate multiplied by 20 | 19.16 | 25.68 |
| Per-over ridge regression | 14.79 | 19.92 |

Errors use continuous outputs before display rounding and weight every observed state equally. States from the same game are correlated. No team, player, weather, live data or second-innings outcome is used. These are separate models from the legacy repository.

**Historical ranges.** For each season in 2022–24, fit regressions on all earlier seasons and measure the absolute error of rounded projections. Pool these calibration errors by completed over. Use the nearest-rank 80th percentile as the distance on each side of the forecast, with a floor at the current score. The range is withheld when runs or wickets fall outside the observed training bounds for that over. In 2025–26 the deployed function returned ranges on 2,096 of 2,112 test states. Of those, 1,701 (81.2%) contained the actual total. Mean range width was 48.6 runs. The 16 excluded states still receive a point estimate and an extrapolation warning.

## Reproduce the run

Download public archives into a local data directory with `python training/download.py`. Check the hashes against the report. The Cricsheet endpoint changes as games are added. Use a matching archive for the original split and metrics. Running training regenerates the models and metrics in your working directory. Preserve the released files if comparing experiments.

```sh
python -m pip install -r training/requirements.txt
python training/train.py
```

For Colab, use the [official CLI](https://github.com/googlecolab/google-colab-cli) and approve login in your own terminal. The following uses the CPU default. Stop only the named session. If the kernel package versions differ, pin them in that session before training or record the new versions.

```sh
colab new -s live-eval
echo "import os; os.makedirs('/content/core',exist_ok=True)" | colab exec -s live-eval
colab upload -s live-eval core/analysis.py /content/core/analysis.py
colab upload -s live-eval core/__init__.py /content/core/__init__.py
colab upload -s live-eval data/ipl_json.zip /content/ipl_json.zip
colab exec -s live-eval --env DATA_DIR=/content --timeout 180 -f training/train.py
colab download -s live-eval /content/artifacts.zip artifacts.zip
colab stop -s live-eval
```

The archive contains JSON artifacts for the innings model and the corresponding report. Compare metrics before publishing. Keep raw match archives outside source control.
