# Model and dataset notes

The published JSON artifacts came from a free Google Colab CPU session using Python 3.13.18, scikit-learn 1.6.1 and NumPy 2.4.6. The run imported only public data archives. [Exact measurements, version information and input hashes](models/metrics.json) accompany the [training script](training/train.py). Results are specific to these splits. Production uses Python arithmetic over the exported weights, without downloading models at request time.

## Signal check

Unexpected texts can pose as payment problems or job offers. The [FTC describes these situations](https://consumer.ftc.gov/consumer-alerts/2025/04/unexpected-text-scam). The practical task is deciding which messages to review. This model measures resemblance to labeled SMS spam. It cannot verify sender identity or distinguish every fraud attempt from a legitimate message.

**Data.** Almeida and Hidalgo (2011), [SMS Spam Collection](https://doi.org/10.24432/C5CC84), UCI, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The archive contains 5,574 lines. Normalizing case and whitespace and keeping the first occurrence yielded 5,159 unique messages. The stratified random split used seed 42, with 4,127 training and 1,032 test messages. The vocabulary and IDF values were fitted only on training messages.

**Model.** Sublinear term frequency, L2-normalized TF-IDF, ASCII alphanumeric tokens, minimum document frequency 3. Logistic regression uses balanced class weights, C of 6 and a decision threshold of 0.5. Term contributions are signed contributions to the logit. The score is uncalibrated. The UI abstains on inputs with no known tokens.

| Method | Spam precision | Recall | F1 |
|---|---:|---:|---:|
| Always classify as legitimate | 0 | 0 | 0 |
| Six keywords | 0.797 | 0.430 | 0.558 |
| Logistic regression | 0.953 | 0.945 | 0.949 |

The test set contained 128 spam messages. The classifier caught 121, missed 7 and flagged 6 of the 904 legitimate messages. The baseline keywords were free, win, prize, claim, urgent and winner. Near-duplicate campaigns can still span the split. Old, largely English messages and geographic sampling limit transfer to other languages, modern phishing and regional slang. Redact personal information before submitting.

## Day ahead

An operator can compare tomorrow's workload forecast with the simpler decision to repeat a recent day's count. [Forecasting Principles and Practice](https://otexts.com/fpptr/tscv.html) describes the rolling-origin evaluation used here. No future observations are supplied as features.

**Data.** Fanaee-T (2013), [Bike Sharing](https://doi.org/10.24432/C5W894), UCI, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Capital Bikeshare daily rentals in Washington, DC, 2011–2012. We use only the total count in day.csv. After a 14-day warm-up there are 570 training days and 147 test days from August 7 through December 31, 2012. Each test prediction may use earlier observed test days. This is next-day forecasting, with no multi-day performance claim.

**Model.** Positive ridge regression with penalty 1,000 on lags 1, 2, 7 and 14 plus 7- and 14-day means. For scale transfer the released predictor discards the fitted intercept and normalizes the coefficients to sum to one. The evaluation measures that transformed predictor.

| Method | MAE in rentals | RMSE in rentals |
|---|---:|---:|
| Previous week | 1,194.73 | 1,759.66 |
| Yesterday | 878.39 | 1,282.32 |
| Learned blend | 807.07 | 1,199.22 |

The live tool reports each method’s recent mean absolute error for up to 60 rolling days. With 28 or more input days it chooses the lowest local error. With less history it uses the learned blend. The selection window is not an independent estimate of the selected method's future accuracy. Retail, staffing and other domains require their own checks. The inputs must represent consecutive days. Weather, holidays, local shocks and lost sales are unobserved.

## Innings

This product uses data from [Cricsheet](https://cricsheet.org/downloads/), available under the [Open Data Commons Attribution License](https://opendatacommons.org/licenses/by/1-0/). See the [licensing notice](https://cricsheet.org/article/licensing-and-venues-registry/). The archive at training time contained 1,243 IPL match files, through May 31, 2026. The script aggregates runs and wickets at completed overs 5–19. It skips matches with a result method, incomplete first innings without ten wickets, nonstandard over limits and penalty or target fields on the first innings.

**Split and model.** The 1,064 matches before 2025 train separate ridge regressions for each completed over. Each uses current runs, wickets and squared wickets to predict remaining runs, floored at zero. All states from a match stay on the same side of the date cutoff. The 142 held-out matches supply 2,112 states.

| Method | MAE in runs | RMSE in runs |
|---|---:|---:|
| Current run rate multiplied by 20 | 19.16 | 25.68 |
| Per-over ridge regression | 14.79 | 19.92 |

Errors use continuous outputs before display rounding and weight every observed state equally. States from the same game are correlated. No team, player, weather, live data or second-innings outcome is used. These are separate models from the legacy repository.

## Reproduce the run

Download public archives into a local data directory with `python training/download.py`. Check the hashes against the report. The Cricsheet endpoint changes as games are added. Use a matching archive for the original split and metrics. Running training regenerates the models and metrics in your working directory. Preserve the released files if comparing experiments.

```sh
python -m pip install -r training/requirements.txt
python training/train.py
```

For Colab, use the [official CLI](https://github.com/googlecolab/google-colab-cli) and approve login in your own terminal. The following uses the CPU default. Stop only the named session. If the kernel package versions differ, pin them in that session before training or record the new versions.

```sh
colab new -s live-eval
colab upload -s live-eval data/sms.zip /content/sms.zip
colab upload -s live-eval data/bikes.zip /content/bikes.zip
colab upload -s live-eval data/ipl_json.zip /content/ipl_json.zip
colab exec -s live-eval --env DATA_DIR=/content --timeout 180 -f training/train.py
colab download -s live-eval /content/artifacts.zip artifacts.zip
colab stop -s live-eval
```

The archive contains JSON artifacts for the three models and the corresponding report. Compare metrics before publishing. Keep raw message and match archives outside source control.
