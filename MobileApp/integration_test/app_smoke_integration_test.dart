import 'package:integration_test/integration_test.dart';

import 'support/smoke_scenarios.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();
  defineMobileSmokeIntegrationTests();
}
