import json,pathlib,sys,tempfile,unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
server=pathlib.Path(__file__).resolve().parent
sys.path.insert(0,str(server))
import publish_home as publisher


class SpendHistoryTest(unittest.TestCase):
    def test_corrected_counts_override_legacy_without_losing_unavailable_providers(self):
        day = "2026-12-19"
        summary = {"buckets": [{"day": day, "providerInstanceId": "active", "costUsd": 1.5,
                                "totals": {"uncachedInputTokens": 10, "cachedInputTokens": 20,
                                           "cacheCreationTokens": 30, "outputTokens": 40,
                                           "reasoningTokens": 15}}]}
        observed = publisher.spend(summary)
        self.assertEqual(observed, {day: {"active": [1.5, 100]}})

        with tempfile.TemporaryDirectory() as folder:
            legacy = pathlib.Path(folder) / "usage-history.json"
            corrected = legacy.with_name("usage-history-processed-v1.json")
            original = json.dumps({day: {"active": [2, 115], "retired": [1, 70]}})
            legacy.write_text(original, encoding="utf-8")
            with (patch.object(publisher, "LEGACY_SPEND_HISTORY", legacy),
                  patch.object(publisher, "SPEND_HISTORY", corrected)):
                expected = {day: {"active": [2, 100], "retired": [1, 70]}}
                self.assertEqual(publisher.merge_spend_history(observed), expected)
                self.assertEqual(publisher.merge_spend_history({day: {"active": [1, 50]}}), expected)
                self.assertEqual(publisher.merge_spend_history({}), expected)
            self.assertEqual(legacy.read_text(encoding="utf-8"), original)
            self.assertEqual(json.loads(corrected.read_text(encoding="utf-8")), observed)


class RestartHistoryTest(unittest.TestCase):
    def test_interrupted_save_keeps_previous_usage_after_restart(self):
        with tempfile.TemporaryDirectory() as folder:
            history=pathlib.Path(folder)/'limits-history.json'
            old=[{'t':'2026-11-17T12:00:00+00:00','claudeWeekUsed':{'fixture':20}}, {'t':'2026-11-18T12:00:00+00:00','claudeWeekUsed':{'fixture':30}}]
            history.write_text(json.dumps(old),encoding='utf-8')
            real_write=pathlib.Path.write_text
            def interrupted_write(path,data,*args,**kwargs):
                if path==history:
                    with path.open('w',encoding='utf-8') as stream:
                        stream.write('[')
                    raise OSError('simulated shutdown during history write')
                return real_write(path,data,*args,**kwargs)
            real_replace=publisher.os.replace
            def interrupted_replace(src,dst):
                if pathlib.Path(dst)==history:
                    raise OSError('simulated shutdown before history replacement')
                return real_replace(src,dst)
            with patch.object(publisher,'HISTORY',history):
                with patch.object(pathlib.Path,'write_text',interrupted_write),patch.object(publisher.os,'replace',interrupted_replace):
                    with self.assertRaises(OSError):
                        publisher.update_history([], '2026-11-18T13:00:00+00:00')
                # A new invocation after the restart must still return prior dates.
                restored=publisher.update_history([], '2026-11-19T13:00:00+00:00')
            self.assertTrue(all(row in restored for row in old), 'previous usage vanished after interrupted save and restart')

    def test_normal_restart_retains_prior_samples_and_new_weekly_usage(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(publisher,'HISTORY',pathlib.Path(folder)/'limits-history.json'):
            account={'id':'fixture','plan':'Claude Max','windows':[{'durationMins':10080,'usedPercent':20}]}
            publisher.update_history([account], '2026-11-17T12:00:00+00:00')
            account['windows'][0]['usedPercent']=30
            # Independent invocation reloads persisted state, with no in-memory cache.
            rows=publisher.update_history([account], '2026-11-18T12:00:00+00:00')
            self.assertEqual([point[1:] for point in publisher.claude_series(rows,[account])],[[400,500],[350,500]])
            self.assertEqual(json.loads(publisher.HISTORY.read_text()),json.loads(publisher.HISTORY.with_suffix('.json.bak').read_text()))

    def test_corrupt_or_missing_archive_recovers_from_backup(self):
        for damage in ('[', '{"wrong":"shape"}', 'missing'):
            with self.subTest(damage=damage), tempfile.TemporaryDirectory() as folder, patch.object(publisher,'HISTORY',pathlib.Path(folder)/'limits-history.json'):
                old=[{'t':'2026-11-17T12:00:00+00:00','claudeWeekUsed':{'fixture':20}}]
                publisher.HISTORY.with_suffix('.json.bak').write_text(json.dumps(old),encoding='utf-8')
                if damage!='missing':
                    publisher.HISTORY.write_text(damage,encoding='utf-8')
                rows=publisher.update_history([], '2026-11-19T13:00:00+00:00')
                self.assertIn(old[0],rows)
                self.assertIn(old[0],json.loads(publisher.HISTORY.read_text()))

    def test_unrecoverable_archive_is_preserved(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(publisher,'HISTORY',pathlib.Path(folder)/'limits-history.json'):
            publisher.HISTORY.write_text('[',encoding='utf-8')
            with self.assertRaisesRegex(RuntimeError,'preserved'):
                publisher.update_history([], '2026-11-19T13:00:00+00:00')
            self.assertEqual(publisher.HISTORY.read_text(),'[')
            self.assertFalse(publisher.HISTORY.with_suffix('.json.bak').exists())

    def test_failed_backup_save_leaves_archive_and_backup_unchanged(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(publisher,'HISTORY',pathlib.Path(folder)/'limits-history.json'):
            publisher.update_history([], '2026-11-17T12:00:00+00:00')
            old=publisher.HISTORY.read_bytes()
            with patch.object(publisher.os,'replace',side_effect=OSError('interrupted backup replacement')):
                with self.assertRaises(OSError):
                    publisher.update_history([], '2026-11-19T13:00:00+00:00')
            self.assertEqual(publisher.HISTORY.read_bytes(),old)
            self.assertEqual(publisher.HISTORY.with_suffix('.json.bak').read_bytes(),old)
            self.assertEqual(list(pathlib.Path(folder).glob('*.tmp')),[])


class HistoryGrowthTest(unittest.TestCase):
    NOW = datetime(2026, 12, 30, 12, tzinfo=timezone.utc)

    def rows(self, days):
        """What the two-minute task has saved after this many days."""
        return [{"t": (self.NOW - timedelta(minutes=2 * i)).isoformat(timespec="seconds"), "claudeWeekUsed": {"fixture": i % 100}}
                for i in range(days * 720, 0, -1)]

    def test_saved_history_shrinks_to_recent_samples_and_one_per_older_day(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(publisher, "HISTORY", pathlib.Path(folder) / "limits-history.json"):
            before = self.rows(40)
            publisher.HISTORY.write_text(json.dumps(before), encoding="utf-8")
            account = {"id": "fixture", "plan": "Claude Max", "windows": [{"durationMins": 10080, "usedPercent": 7}]}
            for minutes in (0, 2, 4):
                now_iso = (self.NOW + timedelta(minutes=minutes)).isoformat(timespec="seconds")
                publisher.update_history([account], now_iso)
            saved = json.loads(publisher.HISTORY.read_text(encoding="utf-8"))
            cutoff = self.NOW + timedelta(minutes=4) - timedelta(days=publisher.HISTORY_DAYS)
            old = [datetime.fromisoformat(r["t"]) for r in saved if datetime.fromisoformat(r["t"]) < cutoff]
            recent = [datetime.fromisoformat(r["t"]) for r in saved if datetime.fromisoformat(r["t"]) >= cutoff]
            self.assertEqual(len(old), len({t.astimezone().date() for t in old}), "one sample per older day")
            self.assertGreaterEqual(len(old), 32, "no older day is lost")
            self.assertLessEqual(len(recent), publisher.HISTORY_DAYS * 144 + 2)
            self.assertTrue(all((b - a).total_seconds() >= 600 for a, b in zip(recent, recent[1:-1])))
            self.assertEqual(saved[-1], {"t": now_iso, "claudeWeekUsed": {"fixture": 7}})
            self.assertEqual(saved, json.loads(publisher.HISTORY.with_suffix(".json.bak").read_text(encoding="utf-8")))
            # The untouched copy from before the first trim is not replaced by a later run.
            full = json.loads((pathlib.Path(folder) / "limits-history.full.json").read_text(encoding="utf-8"))
            self.assertEqual(full[:-1], before)

    def test_published_series_stops_growing(self):
        now_iso = self.NOW.isoformat(timespec="seconds")
        sizes = []
        for days in (10, 120):
            with tempfile.TemporaryDirectory() as folder, patch.object(publisher, "HISTORY", pathlib.Path(folder) / "limits-history.json"), \
                 patch.object(publisher, "OUT", pathlib.Path(folder) / "home.json"), patch.object(publisher, "CLAUDE_PLANS", pathlib.Path(folder) / "plans.json"), \
                 patch.object(publisher, "database", return_value=([], {})), patch.object(publisher, "issue_session", return_value={"token": ""}), \
                 patch.object(publisher, "revoke_session"), patch.object(publisher, "read_t3", return_value=({}, [], [])), \
                 patch.object(publisher, "merge_spend_history", return_value={}), patch.object(publisher, "codex_series", return_value=[]), \
                 patch.object(publisher, "ai_activity", return_value={}), patch.object(publisher.home_extras, "weather", return_value=None), \
                 patch.object(publisher.home_extras, "status", return_value=None), \
                 patch.object(publisher, "datetime", wraps=datetime) as clock, patch.object(sys, "argv", ["publish_home.py"]):
                clock.now.return_value = self.NOW
                publisher.HISTORY.write_text(json.dumps(self.rows(days)), encoding="utf-8")
                publisher.main()
                series = json.loads(publisher.OUT.read_text(encoding="utf-8"))["claudeSeries"]
            self.assertGreaterEqual(series[0][0], int((self.NOW - timedelta(days=publisher.HISTORY_DAYS)).timestamp()))
            self.assertLess(series[0][0], int((self.NOW - timedelta(days=7)).timestamp()), "the chart's own days are all there")
            sizes.append(len(series))
        self.assertEqual(sizes[0], sizes[1])


class RecoveredHistoryTest(unittest.TestCase):
    def test_original_aggregate_keeps_historical_capacity_after_account_swap(self):
        history = [{"t": "2026-11-12T21:04:29+00:00", "claudePool": [273, 600]}]
        # Today the same instance id refers to Pro; the original aggregate
        # must retain the Max+Pro capacity it had when it was observed.
        accounts = [{"id": "claude_jordan", "plan": "Claude Pro"}]
        self.assertEqual(publisher.claude_series(history, accounts), [[1794517469, 273, 600]])

    def test_restored_records_survive_the_next_publisher_invocation(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(publisher, 'HISTORY', pathlib.Path(folder) / 'limits-history.json'):
            old = {"t": "2026-11-17T12:00:00+00:00", "claudePool": [500, 600],
                   "recovery": {"method": "rate-limit-events"}}
            publisher.HISTORY.write_text(json.dumps([old]), encoding='utf-8')
            rows = publisher.update_history([], '2026-11-19T13:00:00+00:00')
            self.assertIn(old, json.loads(publisher.HISTORY.read_text()))
            self.assertEqual(publisher.claude_series(rows, [])[0][1:], [500, 600])

    def test_invalid_recovered_aggregates_do_not_publish_false_points(self):
        for invalid in ([999, 600], [-1, 600], [1, 0], [True, 600], [1], [1, float('inf')]):
            with self.subTest(pool=invalid):
                self.assertEqual(publisher.claude_series([{"t": "2026-11-17T12:00:00+00:00", "claudePool": invalid}], []), [])

class GatewaySourceTest(unittest.TestCase):
    def test_gateway_claude_accounts_join_the_claude_pool_not_codex(self):
        win=lambda used:{"kind":"weekly","windowDurationMins":10080,"usedPercent":used}
        sources=[{"id":"codex_gateway","label":"Gateway accounts","accounts":[
            {"id":"a1","driver":"codex","email":"Riley","plan":"ChatGPT Plus","usageLimits":{"windows":[win(30)]}},
            {"id":"claude-someone@example.com.json","driver":"claudeAgent","email":"someone@example.com","plan":"Claude Subscription","usageLimits":{"windows":[win(16)]}},
            {"id":"g1","driver":"gemini","email":"Gem","usageLimits":{"windows":[win(5)]}}]}]
        providers=[{"driver":"claudeAgent","instanceId":"claude_casey","displayName":"Casey","auth":{"type":"Claude Max"},"usageLimits":{"windows":[win(95)]}}]
        lim=publisher.limits(providers,sources)
        self.assertEqual([a["label"] for a in lim["codex"]["accounts"]],["Riley"])
        self.assertTrue(lim["codex"]["accounts"][0]["id"].startswith("gateway-codex-"))
        self.assertEqual([c["label"] for c in lim["claude"]],["Casey","Gateway 1"])
        gateway=lim["claude"][1]
        self.assertTrue(gateway["id"].startswith("gateway-claude-"))
        self.assertNotIn("example.com",json.dumps(lim))
        # Max ($100) is 5x, the gateway's Pro account 1x: 600% here.
        self.assertEqual(sum(publisher.claude_weight(c["plan"]) for c in lim["claude"])*100,600)

    def test_gateway_account_continues_a_native_profile(self):
        # 2026-12-17: Casey moved from a native profile into the gateway. config.local.json maps the
        # gateway email to the old id, label and plan, so his limit history and Max weight carry on.
        win=lambda used:{"kind":"weekly","windowDurationMins":10080,"usedPercent":used}
        sources=[{"id":"codex_gateway","accounts":[
            {"id":"claude-added-1.json","driver":"claudeAgent","email":"Casey@Example.com","plan":"Claude Subscription","usageLimits":{"windows":[win(40)]}},
            {"id":"claude-added-2.json","driver":"claudeAgent","email":"other@example.com","plan":"Claude Subscription","usageLimits":{"windows":[win(10)]}}]}]
        local={"claudeGatewayAccounts":{"casey@example.com":{"id":"claude_casey","label":"Casey","plan":"Claude Max"}}}
        with patch.dict(publisher.feedconfig.LOCAL, local, clear=False):
            lim=publisher.limits([],sources)
        self.assertEqual([(c["id"],c["label"],c["plan"]) for c in lim["claude"]][0],("claude_casey","Casey","Claude Max"))
        self.assertTrue(lim["claude"][1]["id"].startswith("gateway-claude-"))
        self.assertNotIn("example.com",json.dumps(lim).lower())
        self.assertEqual(sum(publisher.claude_weight(c["plan"]) for c in lim["claude"])*100,600)

    def test_removed_accounts_keep_their_weight_in_the_series(self):
        history=[{"t":"2026-12-10T12:00:00+00:00","claudeWeekUsed":{"claudeAgent":50,"claude_casey":20}},
                 {"t":"2026-12-17T12:00:00+00:00","claudeWeekUsed":{"claude_casey":40,"gateway-claude-x":10}}]
        current=[{"id":"claude_casey","plan":"Claude Max"},{"id":"gateway-claude-x","plan":"Claude Subscription"}]
        with tempfile.TemporaryDirectory() as folder, patch.object(publisher,'CLAUDE_PLANS',pathlib.Path(folder)/'claude-plans.json'), \
             patch.dict(publisher.feedconfig.LOCAL,{"claudePlans":{"claudeAgent":"Claude Max"}},clear=False):
            plans=publisher.remember_claude_plans(current)
            self.assertEqual(plans,{"claudeAgent":"Claude Max","claude_casey":"Claude Max","gateway-claude-x":"Claude Subscription"})
            # Jordan (claudeAgent, Max) is gone from the live list but its Dec 10 sample still weighs 500%.
            series=publisher.claude_series(history,current,plans)
            self.assertEqual([p[1:] for p in series],[[650,1000],[390,600]])
            # Plans are remembered: a later run without the seed and without Casey still knows both.
            with patch.dict(publisher.feedconfig.LOCAL,{"claudePlans":{}},clear=False):
                again=publisher.remember_claude_plans([])
            self.assertEqual(again["claude_casey"],"Claude Max")
            self.assertEqual(again["claudeAgent"],"Claude Max")

if __name__=='__main__':
    unittest.main()
