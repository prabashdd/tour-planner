import java.sql.*;
import java.util.*;

// READ-ONLY schema + row-count dump of the legacy DB. Never writes.
public class Schema {
    public static void main(String[] a) throws Exception {
        String url = "jdbc:postgresql://localhost:5432/" + a[0];
        try (Connection c = DriverManager.getConnection(url, "postgres", "postgres")) {
            c.setReadOnly(true);
            c.setAutoCommit(false);
            Map<String, List<String>> cols = new TreeMap<>();
            try (Statement s = c.createStatement();
                 ResultSet r = s.executeQuery("select table_name, column_name, data_type, is_nullable, character_maximum_length from information_schema.columns where table_schema='public' order by table_name, ordinal_position")) {
                while (r.next()) {
                    cols.computeIfAbsent(r.getString(1), k -> new ArrayList<>())
                        .add(r.getString(2) + " " + r.getString(3) + (r.getString(4).equals("NO") ? " NN" : ""));
                }
            }
            for (var e : cols.entrySet()) {
                long n = -1;
                try (Statement s = c.createStatement(); ResultSet r = s.executeQuery("select count(*) from \"" + e.getKey() + "\"")) {
                    r.next(); n = r.getLong(1);
                }
                System.out.println("## " + e.getKey() + " (" + n + " rows)");
                System.out.println("   " + String.join(", ", e.getValue()));
            }
            c.rollback();
        }
    }
}
